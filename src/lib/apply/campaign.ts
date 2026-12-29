import { getGmailStatus, isGmailConfigured } from '@/lib/gmail/connection';
import { recordApplication, recordOutcome } from '@/lib/apply/record';
import { dailyLimit } from '@/lib/apply/sender';
import { extractResumeText } from '@/lib/resume/extract';
import { createAdminSupabase } from '@/lib/supabase/server';
import {
  istDayStart,
  safeHttps,
  statusLabel,
  type MissingStep,
  type PortalApplication,
  type PortalData,
  type PortalEmail,
  type PortalJob,
  type PortalLink,
  type PortalReply,
} from '@/components/portal/shared';
import type { FulfillmentRow, IntakeData, JobApplicationRow } from '@/lib/supabase/types';
import { BY_TEAM, companyKey, type Campaign, type CampaignAnswers, type CampaignStatus, type GmailStatus, type Job, type JobMatch, type MatchOutcome } from './types';
import { logError } from '@/lib/log';

type Db = NonNullable<ReturnType<typeof createAdminSupabase>>;
const OPEN: CampaignStatus[] = ['setup', 'running', 'paused'];

/** An error whose message is written for the customer. */
export class PortalError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function db(): Db {
  const admin = createAdminSupabase();
  if (!admin) throw new PortalError('Accounts are not set up yet.', 503);
  return admin;
}

/** Stops on a database error instead of treating it as "no rows". The detail goes to the server log only. */
function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) {
    logError('campaign', 'failed', res.error.message);
    throw new PortalError('Something went wrong on our side. Please try again.', 500);
  }
  return res.data;
}

/* ---------- checking what the customer typed ---------- */

const text = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

export function cleanList(v: unknown, maxItems: number, maxLength = 80): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n;]/) : [];
  const seen = new Map<string, string>();
  for (const item of raw) {
    const t = text(item, maxLength);
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    if (seen.size >= maxItems) break;
  }
  return [...seen.values()];
}

function cleanUrl(v: unknown, name: string, linkedin = false): string {
  const t = text(v, 300);
  if (!t) return '';
  const url = safeHttps(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`);
  const host = url ? new URL(url).hostname : '';
  if (!url || !host.includes('.')) throw new PortalError(`Check your ${name} link. It should look like a web address.`);
  if (linkedin && host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
    throw new PortalError('Your LinkedIn link should start with linkedin.com/in/');
  }
  return url;
}

export interface Preferences {
  roles: string[];
  locations: string[];
  remote_ok: boolean;
  experience_years: number;
  excluded_companies: string[];
  answers: CampaignAnswers;
}

export function parsePreferences(body: Record<string, unknown>): Preferences {
  const roles = cleanList(body.roles, 10);
  const locations = cleanList(body.locations, 15);
  const remote_ok = body.remote_ok === true;
  const years = Number(body.experience_years);
  if (!roles.length) throw new PortalError('Add at least one job role.');
  if (!locations.length && !remote_ok) throw new PortalError('Add at least one city, or allow remote jobs.');
  if (body.experience_years === '' || body.experience_years == null || !Number.isFinite(years) || years < 0 || years > 50) {
    throw new PortalError('Choose your years of experience.');
  }
  const a = (body.answers && typeof body.answers === 'object' ? body.answers : {}) as Record<string, unknown>;
  const phone = text(a.phone, 25);
  const digits = phone.replace(/\D/g, '').length;
  if (phone && (!/^[+\d][\d\s()-]*$/.test(phone) || digits < 10 || digits > 15)) throw new PortalError('Check your phone number. It needs at least 10 digits.');
  return {
    roles,
    locations,
    remote_ok,
    experience_years: Math.round(years * 10) / 10,
    excluded_companies: cleanList(body.excluded_companies, 50),
    answers: {
      apply_ok: a.apply_ok === true ? new Date().toISOString() : '',
      notice_period: text(a.notice_period, 80),
      current_ctc: text(a.current_ctc, 80),
      expected_ctc: text(a.expected_ctc, 80),
      phone,
      linkedin: cleanUrl(a.linkedin, 'LinkedIn', true),
      portfolio: cleanUrl(a.portfolio, 'portfolio'),
    },
  };
}

/** A resume must sit in the customer's own upload or delivery folder and be a file type we can attach and read. */
export function isOwnResumePath(userId: string, path: unknown): path is string {
  if (typeof path !== 'string' || !userId || path.length > 500 || path.includes('..')) return false;
  const [owner, folder, file, ...rest] = path.split('/');
  return (
    owner === userId &&
    (folder === 'uploads' || folder === 'deliverables') &&
    rest.length === 0 &&
    /^[a-zA-Z0-9._-]+\.(pdf|docx)$/i.test(file || '')
  );
}

/** Uses the lower end of a range, so we never claim more experience than the customer has. */
export function yearsFromLevel(level: string | null | undefined): number {
  if (!level || /fresher/i.test(level)) return 0;
  const n = parseFloat(level.match(/\d+(\.\d+)?/)?.[0] ?? '0');
  return Math.min(50, n);
}

/* ---------- setup ---------- */

/** What has to be done before we look for jobs. Gmail is optional, so it never holds a campaign back. */
export function missingSteps(
  c: Pick<Campaign, 'roles' | 'locations' | 'remote_ok' | 'resume_path' | 'resume_approved_at'>,
): MissingStep[] {
  const out: MissingStep[] = [];
  if (!c.roles.length || (!c.locations.length && !c.remote_ok)) out.push('preferences');
  if (!c.resume_path || !c.resume_approved_at) out.push('resume');
  return out;
}

/** Creates the campaign for a paid applying plan. Safe to call any number of times. */
export async function ensureCampaign(fulfillmentId: string): Promise<Campaign | null> {
  const admin = db();
  const f = must(await admin.from('service_fulfillments').select('*').eq('id', fulfillmentId).maybeSingle()) as FulfillmentRow | null;
  if (!f || f.applications_target <= 0 || (f.service_type !== 'auto_apply_400' && f.service_type !== 'interview_bundle')) return null;

  const bundle = f.service_type === 'interview_bundle';
  const delivered = isOwnResumePath(f.user_id, f.delivered_resume_path) ? f.delivered_resume_path : null;
  // While a page renders, React answers a repeated identical read from memory. A signal turns that off,
  // so the read after an insert really sees the new row.
  const find = async () =>
    must(
      await admin.from('campaigns').select('*').eq('fulfillment_id', f.id).abortSignal(new AbortController().signal).maybeSingle(),
    ) as Campaign | null;

  let c = await find();
  if (!c) {
    if (f.order_id) {
      const order = must(await admin.from('orders').select('status').eq('id', f.order_id).maybeSingle()) as { status: string } | null;
      if (order?.status !== 'paid') return null;
    }
    const { data: p } = await admin
      .from('profiles')
      .select('current_resume_path, whatsapp_number, expected_ctc, linkedin_url, experience_level')
      .eq('id', f.user_id)
      .maybeSingle();
    const intake: IntakeData = f.intake_data || {};
    const uploaded = [intake.resume_path, p?.current_resume_path].find((x) => isOwnResumePath(f.user_id, x)) ?? null;
    const optional = (fn: () => string) => {
      try {
        return fn();
      } catch {
        return ''; // a badly typed link from checkout is left empty for the customer to fill in
      }
    };
    const { error } = await admin.from('campaigns').upsert(
      {
        user_id: f.user_id,
        fulfillment_id: f.id,
        roles: cleanList(intake.target_role, 10),
        locations: cleanList(intake.preferred_locations, 15).filter((l) => !/^(remote|wfh|work from home|any|anywhere)$/i.test(l)),
        experience_years: yearsFromLevel(intake.experience_level || p?.experience_level),
        answers: {
          phone: text(intake.whatsapp_number || p?.whatsapp_number, 25),
          expected_ctc: text(intake.expected_ctc || p?.expected_ctc, 80),
          linkedin: optional(() => cleanUrl(intake.linkedin_url || p?.linkedin_url, 'LinkedIn', true)),
        },
        resume_path: bundle ? delivered : uploaded,
        target: f.applications_target,
      },
      { onConflict: 'fulfillment_id', ignoreDuplicates: true },
    );
    must({ data: null, error });
    c = await find();
  }
  // The rewritten resume arrived after the campaign was made
  if (c && bundle && !c.resume_path && delivered) {
    must(await admin.from('campaigns').update({ resume_path: delivered }).eq('id', c.id).is('resume_path', null).select('id'));
    c = await find();
  }
  return c;
}

/** Moves setup to running when nothing is missing. Never touches paused, stopped or done. */
export async function refreshCampaignStatus(campaignId: string): Promise<CampaignStatus | null> {
  const admin = db();
  const c = must(await admin.from('campaigns').select('*').eq('id', campaignId).maybeSingle()) as Campaign | null;
  if (!c) return null;
  if (c.status !== 'setup' || missingSteps(c).length) return c.status;
  const moved = must(
    await admin
      .from('campaigns')
      .update({ status: 'running' })
      .eq('id', c.id)
      .eq('status', 'setup')
      .not('resume_approved_at', 'is', null)
      .select('id'),
  ) as { id: string }[];
  return moved.length ? 'running' : c.status;
}

/* ---------- changes made by the customer. Every one checks the owner. ---------- */

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

async function ownCampaign(userId: string, campaignId: string, open = true): Promise<Campaign> {
  const c = isUuid(campaignId)
    ? (must(await db().from('campaigns').select('*').eq('id', campaignId).eq('user_id', userId).maybeSingle()) as Campaign | null)
    : null;
  if (!c) throw new PortalError('We could not find that plan in your account.', 404);
  if (open && !OPEN.includes(c.status)) throw new PortalError('This plan has ended, so it cannot be changed.', 409);
  return c;
}

export async function savePreferences(userId: string, campaignId: string, body: Record<string, unknown>) {
  const c = await ownCampaign(userId, campaignId);
  const p = parsePreferences(body);
  // The first yes keeps its date
  if (p.answers.apply_ok && c.answers?.apply_ok) p.answers.apply_ok = c.answers.apply_ok;
  const admin = db();
  must(
    await admin
      .from('campaigns')
      .update({ ...p, answers: { ...c.answers, ...p.answers } })
      .eq('id', c.id)
      .eq('user_id', userId)
      .in('status', OPEN)
      .select('id'),
  );
  // Anything already lined up for a company the customer now leaves out is dropped
  const keys = p.excluded_companies.map(companyKey).filter(Boolean);
  if (keys.length) {
    must(
      await admin
        .from('job_matches')
        .update({ status: 'skipped', error: 'Company left out by the customer' })
        .eq('campaign_id', c.id)
        .in('company_key', keys)
        .in('status', ['found', 'ready'])
        .select('id'),
    );
  }
  return { status: await refreshCampaignStatus(c.id) };
}

/** A different file always needs a new approval, and emails written from the old one are written again. */
export async function setResume(userId: string, campaignId: string, path: unknown) {
  const c = await ownCampaign(userId, campaignId);
  if (!isOwnResumePath(userId, path)) throw new PortalError('Please upload your resume again as a PDF or DOCX file.');
  if (c.resume_path === path) return { status: c.status };
  const admin = db();
  must(
    await admin
      .from('campaigns')
      .update({ resume_path: path, resume_text: null, resume_approved_at: null })
      .eq('id', c.id)
      .eq('user_id', userId)
      .in('status', OPEN)
      .select('id'),
  );
  must(await admin.from('campaigns').update({ status: 'setup' }).eq('id', c.id).eq('status', 'running').select('id'));
  must(
    await admin
      .from('job_matches')
      .update({ status: 'found', subject: null, body: null })
      .eq('campaign_id', c.id)
      .eq('channel', 'email')
      .eq('status', 'ready')
      .select('id'),
  );
  // An email the customer skipped could be put back later, so its old text goes too
  must(
    await admin
      .from('job_matches')
      .update({ subject: null, body: null })
      .eq('campaign_id', c.id)
      .eq('channel', 'email')
      .eq('status', 'skipped')
      .select('id'),
  );
  return { status: c.status === 'running' ? 'setup' : c.status };
}

export async function approveResume(userId: string, campaignId: string, path: unknown, confirmed: unknown) {
  const c = await ownCampaign(userId, campaignId);
  if (confirmed !== true) throw new PortalError('Tick the box to confirm that your resume is true.');
  if (!c.resume_path || c.resume_path !== path || !isOwnResumePath(userId, path)) {
    throw new PortalError('Your resume has changed since you opened this page. Reload it and check the new file.', 409);
  }
  const admin = db();
  const { data: file, error } = await admin.storage.from('resumes').download(path);
  if (error || !file) throw new PortalError('We could not open your resume file. Please upload it again.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let resumeText: string;
  try {
    resumeText = (await extractResumeText(bytes, path.split('/').pop() || 'resume.pdf')).trim();
  } catch (e) {
    throw new PortalError(
      e instanceof Error && e.message ? e.message : 'We could not read any text in this file. Please upload a PDF or DOCX with real text.',
      422,
    );
  }
  if (!resumeText) throw new PortalError('We could not read any text in this file. Please upload a PDF or DOCX with real text.', 422);
  // The path is checked again here, so a file swapped in the meantime is not approved by accident
  const saved = must(
    await admin
      .from('campaigns')
      .update({ resume_text: resumeText, resume_approved_at: new Date().toISOString() })
      .eq('id', c.id)
      .eq('user_id', userId)
      .eq('resume_path', path)
      .in('status', OPEN)
      .select('id'),
  ) as { id: string }[];
  if (!saved.length) throw new PortalError('Your resume changed while we were reading it. Please check it and approve again.', 409);
  return { status: await refreshCampaignStatus(c.id) };
}

export interface ReadResult {
  text: string | null;
  problems: string[];
}
export interface ResumeReading {
  uploaded: ReadResult | null;
  rewritten: ReadResult | null;
}

/** Only things that can be checked in the text itself. Anything about quality is written by a person. */
export function readingProblems(text: string): string[] {
  const out: string[] = [];
  if (!/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) out.push('No email address was found in the text.');
  if (!/(?:\d[\s().-]*){10}/.test(text)) out.push('No phone number was found in the text.');
  return out;
}

async function readFile(ownerId: string, path: unknown): Promise<ReadResult | null> {
  if (!path) return null;
  const failed = (why: string): ReadResult => ({ text: null, problems: [why] });
  if (!isOwnResumePath(ownerId, path)) return failed('We could not open this file.');
  const { data: file, error } = await db().storage.from('resumes').download(path);
  if (error || !file) return failed('We could not open this file.');
  try {
    const text = await extractResumeText(new Uint8Array(await file.arrayBuffer()), path.split('/').pop() || 'resume.pdf');
    return { text, problems: readingProblems(text) };
  } catch (e) {
    return failed(e instanceof Error && e.message ? e.message : 'We could not read any text in this file.');
  }
}

/** The text hiring software gets from the uploaded resume and from the rewritten one. */
export async function readResumes(userId: string, isAdmin: boolean, fulfillmentId: string): Promise<ResumeReading> {
  const f = isUuid(fulfillmentId)
    ? (must(
        await db().from('service_fulfillments').select('user_id, intake_data, delivered_resume_path').eq('id', fulfillmentId).maybeSingle(),
      ) as Pick<FulfillmentRow, 'user_id' | 'intake_data' | 'delivered_resume_path'> | null)
    : null;
  if (!f || (f.user_id !== userId && !isAdmin)) throw new PortalError('We could not find that resume in your account.', 404);
  const [uploaded, rewritten] = await Promise.all([
    readFile(f.user_id, f.intake_data?.resume_path),
    readFile(f.user_id, f.delivered_resume_path),
  ]);
  return { uploaded, rewritten };
}

export async function resumeDownloadUrl(userId: string, campaignId: string): Promise<string> {
  const c = await ownCampaign(userId, campaignId, false);
  if (!isOwnResumePath(userId, c.resume_path)) throw new PortalError('There is no resume here yet.', 404);
  const { data, error } = await db().storage.from('resumes').createSignedUrl(c.resume_path, 120);
  if (error || !data?.signedUrl) throw new PortalError('We could not open your resume. Please try again.', 502);
  return data.signedUrl;
}

export async function setPaused(userId: string, campaignId: string, paused: boolean) {
  const c = await ownCampaign(userId, campaignId);
  const rows = must(
    await db()
      .from('campaigns')
      .update({ status: paused ? 'paused' : 'setup' })
      .eq('id', c.id)
      .eq('user_id', userId)
      .eq('status', paused ? 'running' : 'paused')
      .select('id'),
  ) as { id: string }[];
  if (!rows.length) return { status: c.status };
  return { status: paused ? ('paused' as const) : await refreshCampaignStatus(c.id) };
}

const LOW_MATCH = 'low_match';

async function ownMatch(userId: string, matchId: string): Promise<JobMatch> {
  const m = isUuid(matchId)
    ? (must(await db().from('job_matches').select('*').eq('id', matchId).eq('user_id', userId).maybeSingle()) as JobMatch | null)
    : null;
  // A row with this error only remembers that a job did not fit. The customer never sees it.
  if (!m || m.error === LOW_MATCH) throw new PortalError('We could not find that job in your list.', 404);
  return m;
}

export async function readMatch(userId: string, matchId: string) {
  const m = await ownMatch(userId, matchId);
  return { to_email: m.to_email, subject: m.subject, body: m.body, answers: m.answers, sent_at: m.sent_at };
}

/** Only a job that is still waiting can be skipped. An email being sent is out of reach. */
export async function skipMatch(userId: string, matchId: string) {
  const m = await ownMatch(userId, matchId);
  const rows = must(
    await db()
      .from('job_matches')
      .update({ status: 'skipped', error: null })
      .eq('id', m.id)
      .eq('user_id', userId)
      .eq('status', 'ready')
      .select('id'),
  ) as { id: string }[];
  if (!rows.length) throw new PortalError(m.channel === 'email' ? 'This email is already being sent, so it cannot be stopped.' : 'This job is no longer on your list.', 409);
}

/** Undo for skipMatch. Rows skipped by the system carry a reason in `error` and stay skipped. */
export async function unskipMatch(userId: string, matchId: string) {
  const m = await ownMatch(userId, matchId);
  if (m.channel === 'email' && (!m.subject || !m.body)) throw new PortalError('This email can no longer be put back.', 409);
  const { data, error } = await db()
    .from('job_matches')
    .update({ status: 'ready' })
    .eq('id', m.id)
    .eq('user_id', userId)
    .eq('status', 'skipped')
    .is('error', null)
    .select('id');
  if (error || !data?.length) throw new PortalError('This job can no longer be put back.', 409);
}

export async function markApplied(userId: string, matchId: string) {
  const m = await ownMatch(userId, matchId);
  if (m.channel !== 'link') throw new PortalError('We send this one by email, so there is nothing for you to do.', 409);
  const admin = db();
  const rows = must(
    await admin
      .from('job_matches')
      .update({ status: 'applied', sent_at: new Date().toISOString() })
      .eq('id', m.id)
      .eq('user_id', userId)
      .eq('channel', 'link')
      .eq('status', 'ready')
      .select('*'),
  ) as JobMatch[];
  if (!rows.length) {
    if (m.status === 'applied') return; // a second tap
    throw new PortalError('This job is no longer on your list.', 409);
  }
  const [job, campaign] = await Promise.all([
    admin.from('jobs').select('*').eq('id', m.job_id).single(),
    admin.from('campaigns').select('*').eq('id', m.campaign_id).single(),
  ]);
  await recordApplication(rows[0], must(job) as Job, must(campaign) as Campaign);
}

const CUSTOMER_OUTCOMES: MatchOutcome[] = ['none', 'replied', 'interview', 'rejected', 'bounced'];

export async function setOutcome(userId: string, matchId: string, outcome: unknown) {
  if (!CUSTOMER_OUTCOMES.includes(outcome as MatchOutcome)) throw new PortalError('Choose one of the options.');
  const m = await ownMatch(userId, matchId);
  if (!['sent', 'sending', 'applied'].includes(m.status)) throw new PortalError('This application has not been sent.', 409);
  if (m.outcome === outcome) return;
  if (outcome === 'bounced' && (m.channel !== 'email' || !m.to_email)) throw new PortalError('This one was not sent by email.', 409);
  if (m.outcome === 'bounced' && outcome !== 'none') throw new PortalError('This is marked as an email that came back. Undo that first.', 409);
  // recordOutcome never puts a weaker outcome over a stronger one, so a correction by the customer goes through 'none'
  if ((outcome === 'replied' || outcome === 'bounced') && m.outcome !== 'none') await recordOutcome(m.id, 'none');
  await recordOutcome(m.id, outcome as MatchOutcome);
}

export async function markReplyRead(userId: string, replyId: string) {
  if (!isUuid(replyId)) throw new PortalError('We could not find that reply.', 404);
  must(
    await db().from('replies').update({ read_at: new Date().toISOString() }).eq('id', replyId).eq('user_id', userId).is('read_at', null).select('id'),
  );
}

/* ---------- reading everything the portal shows ---------- */

const JOB_FIELDS = 'job:jobs(title,company,location,remote,apply_url,source)';
type MatchRow = Pick<JobMatch, 'id' | 'channel' | 'status' | 'outcome' | 'sent_at' | 'claimed_at' | 'created_at' | 'to_email' | 'subject' | 'error'> & { job: PortalJob };

/** Every match that left, or failed to. Read in pages because the database returns at most 1000 rows at a time. */
async function sentMatches(admin: Db, campaignId: string): Promise<MatchRow[]> {
  const out: MatchRow[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(
      await admin
        .from('job_matches')
        .select(`id,channel,status,outcome,sent_at,claimed_at,created_at,to_email,subject,error,${JOB_FIELDS}`)
        .eq('campaign_id', campaignId)
        .in('status', ['sending', 'sent', 'applied', 'failed'])
        .order('sent_at', { ascending: false, nullsFirst: true })
        .order('id')
        .range(from, from + 999),
    ) as unknown as MatchRow[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

const LOG_OUTCOME: Record<string, MatchOutcome> = { interview: 'interview', rejected: 'rejected' };

/** Rows an admin added by hand. Rows written for a match are left out, because the match itself is listed. */
export function logRows(log: JobApplicationRow[], matches: { job: PortalJob }[] = []): PortalApplication[] {
  const key = (company: string, title: string) => `${company}\n${title}`.toLowerCase();
  const known = new Set(matches.map((m) => key(m.job.company, m.job.title)));
  return log
    .filter((r) => !known.has(key(r.company_name, r.job_title)))
    .map((r) => ({
      id: r.id,
      channel: 'log',
      status: 'sent',
      outcome: LOG_OUTCOME[r.status] || 'none',
      via: r.platform === 'Other' ? 'Job site' : r.platform,
      date: r.applied_at,
      company: r.company_name,
      title: r.job_title,
      location: '',
      url: safeHttps(r.job_url),
      source: '',
    }));
}

function toApplications(matches: MatchRow[], log: JobApplicationRow[]): PortalApplication[] {
  return [
    ...matches.map((m) => ({
      id: m.id,
      channel: m.channel,
      status: m.status,
      outcome: m.outcome,
      via: m.channel === 'email' ? 'Email' : m.error === BY_TEAM ? 'Flowmanic' : 'Job site',
      date: m.sent_at || m.claimed_at || m.created_at,
      company: m.job.company,
      title: m.job.title,
      location: m.job.location,
      url: safeHttps(m.job.apply_url),
      source: m.job.source,
    })),
    ...logRows(log, matches),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export async function loadPortal(
  userId: string,
  fulfillments: FulfillmentRow[],
  log: JobApplicationRow[],
  wantedId?: string,
): Promise<PortalData | null> {
  const admin = createAdminSupabase();
  if (!admin) return null;
  const mine = fulfillments.filter((f) => f.user_id === userId && f.applications_target > 0);
  const campaigns = (await Promise.all(mine.map((f) => ensureCampaign(f.id)))).filter((c): c is Campaign => !!c && c.user_id === userId);
  if (!campaigns.length) return null;
  campaigns.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const c = campaigns.find((x) => x.id === wantedId) || campaigns.find((x) => OPEN.includes(x.status)) || campaigns[0];

  const gmail = await getGmailStatus(userId);
  const missing = missingSteps(c);
  if (c.status === 'setup' && !missing.length) c.status = (await refreshCampaignStatus(c.id)) || c.status;

  const matches = () => admin.from('job_matches');
  const [sent, links, upcoming, waiting, replies] = await Promise.all([
    sentMatches(admin, c.id),
    matches()
      .select(`id,shown_on,reason,answers,${JOB_FIELDS}`)
      .eq('campaign_id', c.id)
      .eq('channel', 'link')
      .eq('status', 'ready')
      .order('shown_on', { ascending: false, nullsFirst: false })
      .order('score', { ascending: false })
      .limit(200),
    matches()
      .select(`id,to_email,subject,body,reason,${JOB_FIELDS}`)
      .eq('campaign_id', c.id)
      .eq('channel', 'email')
      .eq('status', 'ready')
      .order('score', { ascending: false })
      .order('created_at')
      .limit(5),
    matches().select('id', { count: 'exact', head: true }).eq('campaign_id', c.id).eq('channel', 'email').eq('status', 'ready'),
    admin
      .from('replies')
      .select('id,match_id,from_email,from_name,subject,body_text,kind,attachment_names,received_at,read_at,m:job_matches!inner(campaign_id)')
      .eq('user_id', userId)
      .eq('m.campaign_id', c.id)
      .order('received_at', { ascending: false })
      .limit(200),
  ]);

  const dayStart = istDayStart().toISOString();
  const readyLinks = (must(links) as unknown as PortalLink[]).map((l) => ({ ...l, job: { ...l.job, apply_url: safeHttps(l.job.apply_url) } }));
  const { resume_text: _private, ...campaign } = c;
  const f = mine.find((x) => x.id === c.fulfillment_id);
  const newest = (iso: string | null) => (iso ? new Date(iso).toISOString() : '');
  return {
    campaign,
    campaigns: campaigns.map(({ id, created_at, status }) => ({ id, created_at, status })),
    gmail,
    gmailOpen: isGmailConfigured(),
    missing,
    isBundle: f?.service_type === 'interview_bundle',
    deliveredPath: f && isOwnResumePath(userId, f.delivered_resume_path) ? f.delivered_resume_path : null,
    limit: dailyLimit(c.first_sent_at),
    sentToday: sent.filter((m) => m.channel === 'email' && m.status !== 'failed' && newest(m.claimed_at || m.sent_at) >= dayStart).length,
    emailsWaiting: waiting.count ?? 0,
    applications: toApplications(sent, log.filter((r) => r.fulfillment_id === c.fulfillment_id)),
    links: readyLinks,
    upcoming: must(upcoming) as unknown as PortalEmail[],
    replies: (must(replies) as unknown as (PortalReply & { m?: unknown })[]).map(({ m: _m, ...r }) => r),
  };
}

/* ---------- list download ---------- */

/** Quotes a value, and stops a spreadsheet from running text that looks like a formula. */
export function csvCell(value: string | null | undefined): string {
  let v = String(value ?? '').replace(/\r\n?/g, '\n');
  if (/^[\s\u00a0\ufeff]*[=+\-@\uff1d\uff0b\uff0d\uff20|]/.test(v) || /^[\t\n]/.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

export function toCsv(rows: (string | null | undefined)[][]): string {
  // The mark at the start tells Excel the file is UTF-8
  return `\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export async function exportCsv(userId: string, campaignId: string): Promise<string> {
  const c = await ownCampaign(userId, campaignId, false);
  const admin = db();
  const [matches, log] = await Promise.all([
    sentMatches(admin, c.id),
    admin.from('job_applications_log').select('*').eq('fulfillment_id', c.fulfillment_id).eq('user_id', userId).limit(1000),
  ]);
  const byId = new Map(matches.map((m) => [m.id, m]));
  return toCsv([
    ['Date', 'Company', 'Job title', 'Location', 'How', 'Status', 'Sent to', 'Email subject', 'Job link'],
    ...toApplications(matches, must(log) as JobApplicationRow[]).map((a) => {
      const m = byId.get(a.id);
      const date = a.date ? new Date(new Date(a.date).getTime() + 330 * 60_000).toISOString().slice(0, 10) : '';
      return [date, a.company, a.title, a.location, a.via, statusLabel(a).text, m?.to_email, m?.subject, a.url];
    }),
  ]);
}

/* ---------- admin ---------- */

export interface AdminCampaign {
  id: string;
  user_id: string;
  status: CampaignStatus;
  stop_reason: string | null;
  target: number;
  /** Jobs that fit and were not taken off the list. */
  found: number;
  sent: number;
  bounced: number;
  replied: number;
  gmail: 'connected' | 'reconnect' | 'none';
  missing: MissingStep[];
  created_at: string;
}

export async function listCampaigns(): Promise<AdminCampaign[]> {
  const admin = db();
  const campaigns = must(await admin.from('campaigns').select('*').order('created_at', { ascending: false }).limit(300)) as Campaign[];
  if (!campaigns.length) return [];
  const connections = must(
    await admin.from('gmail_connections').select('user_id,gmail_address,status').in('user_id', [...new Set(campaigns.map((c) => c.user_id))]),
  ) as { user_id: string; gmail_address: string; status: string }[];
  const gmailOf = new Map(connections.map((g) => [g.user_id, g]));

  const count = async (id: string, kind: 'found' | 'sent' | 'bounced' | 'replied') => {
    const q = admin.from('job_matches').select('id', { count: 'exact', head: true }).eq('campaign_id', id);
    const res = await (kind === 'found'
      ? q.not('status', 'in', '(skipped,failed)')
      : kind === 'sent'
      ? q.in('status', ['sending', 'sent', 'applied'])
      : kind === 'bounced'
        ? q.eq('outcome', 'bounced')
        : q.in('outcome', ['replied', 'interview', 'rejected']));
    must({ data: null, error: res.error });
    return res.count ?? 0;
  };

  const out: AdminCampaign[] = [];
  // Twenty customers at a time, so a long list does not flood the database
  for (let i = 0; i < campaigns.length; i += 20) {
    out.push(
      ...(await Promise.all(
        campaigns.slice(i, i + 20).map(async (c) => {
          const g = gmailOf.get(c.user_id);
          const [found, sent, bounced, replied] = await Promise.all([count(c.id, 'found'), count(c.id, 'sent'), count(c.id, 'bounced'), count(c.id, 'replied')]);
          const status: GmailStatus = { connected: g?.status === 'active', address: g?.gmail_address ?? null, needsReconnect: !!g && g.status !== 'active' };
          return {
            id: c.id,
            user_id: c.user_id,
            status: c.status,
            stop_reason: c.stop_reason,
            target: c.target,
            found,
            sent,
            bounced,
            replied,
            gmail: status.connected ? ('connected' as const) : status.needsReconnect ? ('reconnect' as const) : ('none' as const),
            missing: missingSteps(c),
            created_at: c.created_at,
          };
        }),
      )),
    );
  }
  return out;
}

/** Jobs that can be matched right now. Sources that start with "_" are our own notes, not jobs. */
export async function countOpenJobs(): Promise<number> {
  const { count, error } = await db().from('jobs').select('id', { count: 'exact', head: true }).eq('closed', false).not('source', 'like', '\\_%');
  must({ data: null, error });
  return count ?? 0;
}

export async function stopCampaign(campaignId: string, reason: unknown) {
  const why = text(reason, 300);
  if (!why) throw new PortalError('Write a reason. The customer will see it.');
  if (!isUuid(campaignId)) throw new PortalError('Campaign not found.', 404);
  const rows = must(await db().from('campaigns').update({ status: 'stopped', stop_reason: why }).eq('id', campaignId).in('status', OPEN).select('id')) as { id: string }[];
  if (!rows.length) throw new PortalError('This campaign is not running, so there is nothing to stop.', 409);
  return { status: 'stopped' as const };
}

export async function restartCampaign(campaignId: string) {
  if (!isUuid(campaignId)) throw new PortalError('Campaign not found.', 404);
  const admin = db();
  const c = must(
    await admin.from('campaigns').select('id,f:service_fulfillments(order:orders(status))').eq('id', campaignId).eq('status', 'stopped').maybeSingle(),
  ) as unknown as { f: { order: { status: string } | null } | null } | null;
  if (!c) throw new PortalError('Only a stopped campaign can be restarted.', 409);
  if (c.f?.order && c.f.order.status !== 'paid') throw new PortalError('This order is not paid or was refunded, so the campaign stays stopped.', 409);
  must(await admin.from('campaigns').update({ status: 'setup', stop_reason: null }).eq('id', campaignId).eq('status', 'stopped').select('id'));
  return { status: await refreshCampaignStatus(campaignId) };
}

export interface SystemCheck {
  name: string;
  ready: boolean;
  effect: string;
  settings: string[];
}

/** What is switched on, in plain words. Only yes or no leaves the server, never a value. */
export function systemStatus(env: Record<string, string | undefined> = process.env): SystemCheck[] {
  const has = (...keys: string[]) => keys.every((k) => !!env[k]?.trim());
  const check = (name: string, effect: string, settings: string[], ready = has(...settings)) => ({
    name,
    ready,
    effect,
    settings: ready ? [] : settings.filter((k) => !has(k)),
  });
  return [
    check('Customer Gmail sign-in', 'Customers are not offered Gmail, so jobs that take applications by email are not sent. Job links still work.', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GMAIL_TOKEN_KEY']),
    check('Automatic runs', 'Nothing runs by itself: no job search, no matching and no sending.', [], has('VERCEL')),
    check('AI writing and matching', 'Jobs are matched by title, city and years only, up to 10 a day, and no emails are written.', ['ANTHROPIC_API_KEY']),
    check('Replies in the portal', 'Replies go to the customer’s inbox only and are not shown in the portal.', ['INBOUND_REPLY_DOMAIN', 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET']),
    check('Site address', 'Links in emails may point to the wrong place.', ['NEXT_PUBLIC_SITE_URL']),
    check('Matched jobs on sale', 'The plan with matched jobs shows as opening soon.', ['NEXT_PUBLIC_APPLICATIONS_OPEN'], env.NEXT_PUBLIC_APPLICATIONS_OPEN !== 'false'),
  ];
}
