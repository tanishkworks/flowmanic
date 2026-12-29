import { JOBS_PLAN } from '@/config/brand';
import { createAdminSupabase } from '@/lib/supabase/server';
import { isUuid, logRows, PortalError } from './campaign';
import { recordApplication } from './record';
import { BY_TEAM, LEFT, type Campaign, type CampaignAnswers, type Job, type JobMatch } from './types';
import type { JobApplicationRow } from '@/lib/supabase/types';

const SHOWN = 10;

export interface DeskJob {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  reason: string;
}
export interface DeskCustomer {
  campaignId: string;
  fulfillmentId: string;
  name: string;
  email: string;
  roles: string[];
  locations: string[];
  answers: CampaignAnswers;
  done: number;
  jobs: DeskJob[];
  /** More jobs waiting than the ones shown. */
  more: number;
}

type Db = NonNullable<ReturnType<typeof createAdminSupabase>>;
const must = <T,>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

/** We may apply only while the plan runs, with a resume the customer approved and their permission. */
export const mayApply = (c: Pick<Campaign, 'status' | 'resume_approved_at' | 'answers'>): boolean => c.status === 'running' && !!c.resume_approved_at && !!c.answers?.apply_ok;

type Seen = Pick<JobMatch, 'status' | 'error'> & { job: Pick<Job, 'title' | 'company' | 'location' | 'apply_url' | 'source' | 'remote'> };

/** What we sent for one customer: jobs from their list, and jobs from elsewhere that were typed in by hand. */
async function sentBy(admin: Db, c: Pick<Campaign, 'id' | 'fulfillment_id'>): Promise<number> {
  const [matches, log] = await Promise.all([
    admin.from('job_matches').select('status,error,job:jobs(title,company,location,apply_url,source,remote)').eq('campaign_id', c.id).in('status', ['applied', 'sent']).limit(1000),
    admin.from('job_applications_log').select('*').eq('fulfillment_id', c.fulfillment_id).limit(1000),
  ]);
  const rows = must(matches) as unknown as Seen[];
  return rows.filter((m) => m.error === BY_TEAM).length + logRows(must(log) as JobApplicationRow[], rows as never).length;
}

/** Everyone we still have to apply for, the ones with the fewest applications first. */
export async function loadDesk(admin: Db): Promise<DeskCustomer[]> {
  const campaigns = (must(await admin.from('campaigns').select('*').eq('status', 'running').order('created_at').limit(300)) as Campaign[]).filter(mayApply);
  const all = await Promise.all(
    campaigns.map(async (c): Promise<DeskCustomer> => {
      const [profile, done, open] = await Promise.all([
        admin.from('profiles').select('full_name,email').eq('id', c.user_id).maybeSingle(),
        sentBy(admin, c),
        admin
          .from('job_matches')
          .select('id,reason,job:jobs!inner(title,company,location,apply_url,closed)', { count: 'exact' })
          .eq('campaign_id', c.id)
          .eq('channel', 'link')
          .eq('status', 'ready')
          .is('error', null)
          .eq('jobs.closed', false)
          .order('score', { ascending: false })
          .order('id')
          .limit(SHOWN),
      ]);
      const p = must(profile) as { full_name: string | null; email: string | null } | null;
      const jobs = must(open) as unknown as { id: string; reason: string; job: Job }[];
      return {
        campaignId: c.id, fulfillmentId: c.fulfillment_id, name: p?.full_name || p?.email || 'Customer', email: p?.email || '',
        roles: c.roles, locations: c.locations, answers: c.answers, done,
        jobs: jobs.map((m) => ({ id: m.id, reason: m.reason, title: m.job.title, company: m.job.company, location: m.job.location, url: /^https:\/\//.test(m.job.apply_url ?? '') ? m.job.apply_url! : '' })),
        more: Math.max(0, (open.count ?? 0) - jobs.length),
      };
    }),
  );
  return all.filter((c) => c.done < JOBS_PLAN.applications).sort((a, b) => a.done - b.done);
}

/** The owner applied for a customer, or leaves this job to them (for example because the site needs their own account). */
export async function deskAction(admin: Db, matchId: unknown, action: unknown): Promise<void> {
  if (!isUuid(matchId) || (action !== 'applied' && action !== 'left')) throw new PortalError('Unknown job. Reload the page.');
  const m = must(await admin.from('job_matches').select('*').eq('id', matchId).eq('channel', 'link').maybeSingle()) as JobMatch | null;
  if (!m) throw new PortalError('Unknown job. Reload the page.', 404);
  const c = must(await admin.from('campaigns').select('*').eq('id', m.campaign_id).single()) as Campaign;
  if (!mayApply(c)) throw new PortalError('This customer paused, ended or took back their permission. Do not apply for them. Reload the page.', 409);
  if (action === 'applied' && (await sentBy(admin, c)) >= JOBS_PLAN.applications) throw new PortalError(`This customer already has their ${JOBS_PLAN.applications} applications.`, 409);
  const rows = must(
    await admin
      .from('job_matches')
      .update(action === 'applied' ? { status: 'applied', sent_at: new Date().toISOString(), error: BY_TEAM } : { error: LEFT })
      .eq('id', m.id)
      .eq('status', 'ready')
      .select('*'),
  ) as JobMatch[];
  if (!rows.length) throw new PortalError('The customer already applied to this one or took it off their list. Reload the page.', 409);
  if (action === 'applied') await recordApplication(rows[0], must(await admin.from('jobs').select('*').eq('id', m.job_id).single()) as Job, c);
}
