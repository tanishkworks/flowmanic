import { createAdminSupabase } from '@/lib/supabase/server';
import type { JobAppStatus } from '@/lib/supabase/types';
import type { Campaign, Job, JobMatch, MatchOutcome } from './types';

function admin() {
  const db = createAdminSupabase();
  if (!db) throw new Error('Supabase service role is not configured on this server.');
  return db;
}

/**
 * Adds one line to the customer's application log and refreshes the plan's counter.
 * Call it once per match, after the match itself is saved as 'sent' or 'applied'.
 */
export async function recordApplication(match: JobMatch, job: Job, campaign: Campaign): Promise<void> {
  const db = admin();
  const { error: logErr } = await db.from('job_applications_log').insert({
    fulfillment_id: campaign.fulfillment_id,
    user_id: campaign.user_id,
    company_name: job.company,
    job_title: job.title,
    platform: match.channel === 'email' ? 'Email' : 'Other',
    job_url: job.apply_url,
    status: 'applied',
  });
  if (logErr) throw new Error(`Application log: ${logErr.message}`);

  // Counted from the matches every time, so a missed or repeated call corrects itself
  const { count, error: countErr } = await db
    .from('job_matches')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaign.id)
    .in('status', ['sent', 'applied']);
  if (countErr || count === null) throw new Error(`Application count: ${countErr?.message || 'no count'}`);

  const { error } = await db
    .from('service_fulfillments')
    .update({ applications_completed: count, status: 'in_progress' })
    .eq('id', campaign.fulfillment_id)
    .neq('status', 'completed');
  if (error) throw new Error(`Plan counter: ${error.message}`);
}

/** Outcomes that a new outcome may replace. A customer's own answer is never undone by an automatic one. */
const REPLACES: Record<MatchOutcome, MatchOutcome[]> = {
  bounced: ['none'],
  replied: ['none', 'bounced'],
  interview: ['none', 'replied', 'rejected', 'bounced'],
  rejected: ['none', 'replied', 'interview', 'bounced'],
  none: ['replied', 'interview', 'rejected', 'bounced'],
};

const LOG_STATUS: Partial<Record<MatchOutcome, JobAppStatus>> = {
  replied: 'viewed',
  interview: 'interview',
  rejected: 'rejected',
  none: 'applied',
};

/** Saves what came of an application. Does nothing when the match already has a stronger outcome. */
export async function recordOutcome(matchId: string, outcome: MatchOutcome): Promise<void> {
  const db = admin();
  const { data: match, error } = await db
    .from('job_matches')
    .update({ outcome })
    .eq('id', matchId)
    .in('outcome', REPLACES[outcome])
    .select('campaign_id, job_id')
    .maybeSingle();
  if (error) throw new Error(`Outcome: ${error.message}`);
  const status = LOG_STATUS[outcome];
  if (!match || !status) return;

  // The older log has no match id, so its line is found by job
  const [{ data: campaign }, { data: job }] = await Promise.all([
    db.from('campaigns').select('fulfillment_id').eq('id', match.campaign_id).maybeSingle(),
    db.from('jobs').select('company, title, apply_url').eq('id', match.job_id).maybeSingle(),
  ]);
  if (!campaign || !job) return;
  let q = db
    .from('job_applications_log')
    .update({ status })
    .eq('fulfillment_id', campaign.fulfillment_id)
    .eq('company_name', job.company)
    .eq('job_title', job.title);
  q = job.apply_url ? q.eq('job_url', job.apply_url) : q.is('job_url', null);
  const { error: logErr } = await q;
  if (logErr) throw new Error(`Application log: ${logErr.message}`);
}
