import type { SupabaseClient } from '@supabase/supabase-js';
import { alertTeam } from '@/lib/alerts';
import { accessTokenFor, closeConnection, isGmailConfigured, type GmailConnection } from '@/lib/gmail/connection';
import { buildMessage, isPlainAddress, resumeFilename, resumeType } from '@/lib/gmail/mime';
import type { Fetch } from '@/lib/gmail/oauth';
import { sendMessage } from '@/lib/gmail/send';
import { repliesOpen, replyAddress } from '@/lib/replies/address';
import { createAdminSupabase } from '@/lib/supabase/server';
import { recordApplication } from './record';
import { companyKey, type Campaign, type Job, type JobMatch } from './types';
import { logError, logWarn } from '@/lib/log';

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 5.5 * 3_600_000; // India has no daylight saving time

const START_PER_DAY = 10;
const MAX_PER_DAY = 40;
const GROWTH_PER_DAY = 3; // 40 is reached on day 10

const WINDOW_START = 9 * 60 + 30;
const WINDOW_END = 18 * 60 + 30;
const TICK_MINUTES = 10;
const MAX_PER_TICK = 3;

const MAILBOXES_AT_ONCE = 5;
const LAST_CLAIM_MS = 28_000; // a send started now still ends inside the time limit
const TICK_LIMIT_MS = 50_000;
const STALE_MS = 15 * 60_000;
const MAX_RESUME_BYTES = 5 * 1024 * 1024;

const MIN_BOUNCES = 5;
const BOUNCE_SHARE = 0.1;

const UNKNOWN_RESULT = 'We could not confirm whether Gmail sent this email, so it will not be sent again.';

function istDay(d: Date): number {
  return Math.floor((d.getTime() + IST_OFFSET_MS) / DAY_MS);
}

/** Minutes left in today's sending window, or 0 outside Monday to Friday, 09:30 to 18:30 in India. */
export function minutesLeft(now: Date): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const weekday = ist.getUTCDay();
  const minute = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  if (weekday === 0 || weekday === 6 || minute < WINDOW_START || minute >= WINDOW_END) return 0;
  return WINDOW_END - minute;
}

/** Emails allowed per day: 10 on the first day, 3 more each calendar day, 40 from day 10. */
export function dailyLimit(firstSentAt: string | null, now: Date = new Date()): number {
  const first = firstSentAt ? new Date(firstSentAt) : null;
  if (!first || Number.isNaN(first.getTime())) return START_PER_DAY;
  const days = Math.max(0, istDay(now) - istDay(first));
  return Math.min(MAX_PER_DAY, START_PER_DAY + days * GROWTH_PER_DAY);
}

/** How many to send in this run so the rest of today's emails spread over the time left. */
export function tickQuota(leftToday: number, minutes: number, random: number): number {
  if (leftToday <= 0 || minutes <= 0) return 0;
  const perTick = leftToday / Math.ceil(minutes / TICK_MINUTES);
  // 0.2 per run means one email in about every fifth run
  const whole = Math.floor(perTick) + (random < perTick % 1 ? 1 : 0);
  return Math.min(whole, MAX_PER_TICK, leftToday);
}

export interface SendTickResult {
  sent: number;
  failed: number;
  skipped: string[];
}

export interface SendTickOptions {
  now?: Date;
  /** Everything below exists for tests. */
  db?: SupabaseClient;
  fetch?: Fetch;
  random?: () => number;
  alert?: (subject: string, lines: string[]) => Promise<unknown>;
  onlyCampaigns?: string[];
}

interface Tick {
  db: SupabaseClient;
  now: Date;
  started: number;
  fetch: Fetch;
  random: () => number;
  alert: (subject: string, lines: string[]) => Promise<unknown>;
  result: SendTickResult;
  /** Problems in our own settings, reported to the team once per run. */
  setupProblems: Set<string>;
}

interface Resume {
  bytes: Uint8Array;
  extension: string;
  contentType: string;
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

async function countMatches(db: SupabaseClient, campaignId: string, filter: Record<string, string>): Promise<number> {
  let q = db.from('job_matches').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId);
  q = q.match(filter);
  const { count, error } = await q;
  if (error || count === null) throw new Error(`Count: ${error?.message || 'no count'}`);
  return count;
}

export async function runSendTick(now: Date = new Date()): Promise<SendTickResult> {
  return sendTick({ now });
}

export async function sendTick(options: SendTickOptions): Promise<SendTickResult> {
  const result: SendTickResult = { sent: 0, failed: 0, skipped: [] };
  const db = options.db ?? createAdminSupabase();
  if (!db) return { ...result, skipped: ['The database is not set up.'] };

  const tick: Tick = {
    db,
    now: options.now ?? new Date(),
    started: Date.now(),
    fetch: options.fetch ?? fetch,
    random: options.random ?? Math.random,
    alert: options.alert ?? alertTeam,
    result,
    setupProblems: new Set(),
  };

  // Runs even when sending is closed, so nothing stays on 'sending' forever
  await failStale(tick, options.onlyCampaigns);
  if (!isGmailConfigured()) return { ...result, skipped: ['Gmail sending is not set up.'] };
  if (minutesLeft(tick.now) === 0) return { ...result, skipped: ['Outside sending hours (Monday to Friday, 09:30 to 18:30 in India).'] };

  const queue = await loadMailboxes(tick, options.onlyCampaigns);
  const worker = async () => {
    for (let box = queue.shift(); box; box = queue.shift()) {
      for (const campaign of box.campaigns) {
        if (outOfTime(tick)) return;
        // One customer's problem must never stop the others
        await runCampaign(tick, box, campaign).catch((e: Error) => note(tick, campaign.id, e.message));
      }
    }
  };
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      result.skipped.push('The run reached its time limit.');
      resolve();
    }, TICK_LIMIT_MS - (Date.now() - tick.started));
  });
  await Promise.race([Promise.all(Array.from({ length: MAILBOXES_AT_ONCE }, worker)), limit]);
  clearTimeout(timer);

  // Once an hour is enough for a problem that lasts
  if (tick.setupProblems.size > 0 && tick.now.getUTCMinutes() < TICK_MINUTES) {
    await tick.alert('Emails are not going out', [...tick.setupProblems, 'Check the Google settings of the website.']);
  }
  return { ...result, skipped: [...result.skipped] };
}

function note(tick: Tick, campaignId: string, reason: string): void {
  tick.result.skipped.push(`campaign ${campaignId}: ${reason}`);
}

function outOfTime(tick: Tick): boolean {
  return Date.now() - tick.started > LAST_CLAIM_MS;
}

/** An email stuck on 'sending' may have left before the run was cut off, so it is closed and never retried. */
async function failStale(tick: Tick, only?: string[]): Promise<void> {
  let q = tick.db.from('job_matches').update({ status: 'failed', error: UNKNOWN_RESULT }).eq('status', 'sending');
  if (only) q = q.filter('campaign_id', 'in', `(${only.join(',')})`);
  // The real clock, because the database set claimed_at with its own
  q = q.lt('claimed_at', new Date(Date.now() - STALE_MS).toISOString());
  const { data, error } = await q.select('id');
  if (error) logError('send', 'stale emails not closed', error);
  tick.result.failed += data?.length ?? 0;
}

interface Mailbox {
  /** Everyone who connected this same Gmail address. The daily limit belongs to the address. */
  userIds: string[];
  /** What the address may send today, by the age of its oldest campaign. */
  limit: number;
  connections: Map<string, GmailConnection>;
  campaigns: Campaign[];
}

async function loadMailboxes(tick: Tick, only?: string[]): Promise<Mailbox[]> {
  const { db, now, random } = tick;
  let q = db.from('campaigns').select('*').eq('status', 'running').not('resume_approved_at', 'is', null).not('resume_path', 'is', null);
  if (only) q = q.in('id', only);
  const campaigns = (must(await q.limit(1000), 'Campaigns') ?? []) as Campaign[];
  if (campaigns.length === 0) return [];

  const connections = (must(
    await db
      .from('gmail_connections')
      .select('user_id, gmail_address, refresh_token_enc, status')
      .eq('status', 'active')
      .not('refresh_token_enc', 'is', null)
      .limit(1000),
    'Gmail connections',
  ) ?? []) as GmailConnection[];

  const boxes = new Map<string, Mailbox>();
  const byUser = new Map<string, Mailbox>();
  for (const conn of connections) {
    const key = conn.gmail_address.toLowerCase();
    const box: Mailbox = boxes.get(key) ?? { userIds: [], limit: START_PER_DAY, connections: new Map(), campaigns: [] };
    box.userIds.push(conn.user_id);
    box.connections.set(conn.user_id, conn);
    boxes.set(key, box);
    byUser.set(conn.user_id, box);
  }
  for (const c of campaigns) {
    const box = byUser.get(c.user_id);
    if (!box) continue; // The portal already asks this customer to connect Gmail
    box.campaigns.push(c);
    box.limit = Math.max(box.limit, dailyLimit(c.first_sent_at, now));
  }
  // Random order, so when time runs short it is not always the same people who wait
  return [...boxes.values()]
    .filter((b) => b.campaigns.length > 0)
    .map((b) => ({ b, order: random() }))
    .sort((x, y) => x.order - y.order)
    .map((x) => x.b);
}

/** Emails claimed today from this address, split into this customer's and those of any other account using the same Gmail. */
async function usedToday(tick: Tick, box: Mailbox, userId: string): Promise<{ own: number; others: number }> {
  const dayStart = new Date(istDay(new Date()) * DAY_MS - IST_OFFSET_MS).toISOString();
  const rows = must(
    await tick.db
      .from('job_matches')
      .select('user_id')
      .in('user_id', box.userIds)
      .eq('channel', 'email')
      .gte('claimed_at', dayStart)
      .limit(1000),
    'Emails today',
  ) as { user_id: string }[];
  const own = rows.filter((r) => r.user_id === userId).length;
  return { own, others: rows.length - own };
}

async function runCampaign(tick: Tick, box: Mailbox, campaign: Campaign): Promise<void> {
  const { db, now } = tick;
  if (await stopForBounces(tick, campaign)) return;
  if (await finishAtTarget(tick, campaign)) return;

  // The database counts all of this customer's plans against the limit handed to the claim
  const allowance = async () => {
    const used = await usedToday(tick, box, campaign.user_id);
    const cap = box.limit - used.others;
    return { cap, left: cap - used.own };
  };
  const start = await allowance();
  // The very first email goes out at once, so the customer sees that it works
  const quota = campaign.first_sent_at ? tickQuota(start.left, minutesLeft(now), tick.random()) : Math.min(1, Math.max(0, start.left));
  if (quota === 0) return;
  if ((await countMatches(db, campaign.id, { channel: 'email', status: 'ready' })) === 0) return;

  // Everything that can go wrong for the whole campaign is checked before an email is claimed
  const resume = await loadResume(tick, campaign.resume_path!);
  if (typeof resume === 'string') {
    note(tick, campaign.id, resume);
    return;
  }
  const conn = box.connections.get(campaign.user_id)!;
  const access = await accessTokenFor(db, conn, tick.fetch);
  if (!access.ok) {
    if (access.reason === 'setup') tick.setupProblems.add(access.detail);
    note(tick, campaign.id, access.detail);
    return;
  }
  const name = await customerName(db, campaign);

  let sent = 0;
  // A few extra claims, because a claimed email can still turn out to be for a closed job
  for (let i = 0; i < quota + 3 && sent < quota && !outOfTime(tick); i++) {
    const { cap, left } = await allowance();
    if (left <= 0) return;
    const claimed = must(await db.rpc('claim_next_email', { p_campaign: campaign.id, p_daily_limit: cap }), 'Claim') as JobMatch[] | null;
    const match = claimed?.[0];
    if (!match) break;
    const outcome = await sendClaimed(tick, { campaign, conn, match, resume, name, accessToken: access.accessToken });
    if (outcome === 'sent') sent++;
    if (outcome === 'stop') return;
  }
  if (sent > 0) await finishAtTarget(tick, campaign);
}

/** Why a claimed email must not go out after all, or null when it may. */
async function reasonToSkip(db: SupabaseClient, campaign: Campaign, match: JobMatch, job: Job | null): Promise<string | null> {
  if (!job || job.closed) return 'The job is closed.';
  const to = (match.to_email || '').trim();
  if (!isPlainAddress(to)) return 'The address in the job post is not a valid email address.';
  if (job.apply_email?.trim().toLowerCase() !== to.toLowerCase()) return 'The job post no longer gives this address.';
  if (campaign.excluded_companies.some((c) => companyKey(c) && companyKey(c) === match.company_key)) return 'You asked us to leave out this company.';
  // The database checks this inside one campaign. A customer with two plans needs it across both.
  const { data, error } = await db
    .from('job_matches')
    .select('id')
    .eq('user_id', match.user_id)
    .neq('campaign_id', match.campaign_id)
    .ilike('to_email', to.replace(/[\\%_]/g, '\\$&'))
    .in('status', ['sending', 'sent', 'failed'])
    .limit(1);
  if (error) throw new Error(`Earlier emails: ${error.message}`);
  return data.length > 0 ? 'You already wrote to this address.' : null;
}

async function sendClaimed(
  tick: Tick,
  p: { campaign: Campaign; conn: GmailConnection; match: JobMatch; resume: Resume; name: string; accessToken: string },
): Promise<'sent' | 'next' | 'stop'> {
  const { db, result } = tick;
  const { campaign, match } = p;
  const settle = async (values: Partial<JobMatch>) => {
    const { error } = await db.from('job_matches').update(values).eq('id', match.id).eq('status', 'sending');
    if (error) throw new Error(`Email ${match.id} not updated: ${error.message}`);
  };
  /** Back in line for later. If the resume was changed meanwhile, the text from the old one goes, and a new one is written. */
  const putBack = async (error: string | null = null) => {
    await settle({ status: 'ready', error });
    const now = must(await db.from('campaigns').select('resume_path').eq('id', campaign.id).maybeSingle(), 'Campaign') as Pick<Campaign, 'resume_path'> | null;
    if (!now || now.resume_path === campaign.resume_path) return;
    const { error: failed } = await db.from('job_matches').update({ status: 'found', subject: null, body: null }).eq('id', match.id).eq('status', 'ready');
    if (failed) throw new Error(`Email ${match.id} not updated: ${failed.message}`);
  };

  // Up to the send itself nothing has left, so any problem here puts the email back
  let job: Job;
  let message: string;
  try {
    const found = must(await db.from('jobs').select('*').eq('id', match.job_id).maybeSingle(), 'Job') as Job | null;
    const reason = await reasonToSkip(db, campaign, match, found);
    if (reason) {
      await settle({ status: 'skipped', error: reason });
      return 'next';
    }
    // A pause, a new resume or a disconnect since this run began
    const [fresh, conn] = await Promise.all([
      db.from('campaigns').select('status, resume_path, resume_approved_at').eq('id', campaign.id).maybeSingle(),
      db.from('gmail_connections').select('refresh_token_enc').eq('user_id', campaign.user_id).eq('status', 'active').maybeSingle(),
    ]);
    const c = must(fresh, 'Campaign') as Pick<Campaign, 'status' | 'resume_path' | 'resume_approved_at'> | null;
    const g = must(conn, 'Gmail connection') as Pick<GmailConnection, 'refresh_token_enc'> | null;
    if (c?.status !== 'running' || !c.resume_approved_at || c.resume_path !== campaign.resume_path || g?.refresh_token_enc !== p.conn.refresh_token_enc) {
      await putBack();
      return 'stop';
    }
    job = found!;
    message = buildMessage({
      fromAddress: p.conn.gmail_address,
      fromName: p.name,
      to: match.to_email!.trim(),
      replyTo: repliesOpen() ? replyAddress(match.reply_token) : null,
      subject: match.subject!,
      body: match.body!,
      attachment: { filename: resumeFilename(p.name, p.resume.extension), contentType: p.resume.contentType, bytes: p.resume.bytes },
    });
  } catch (e) {
    await putBack();
    throw e;
  }

  const res = await sendMessage(p.accessToken, message, tick.fetch);
  if (res.kind === 'sent') {
    result.sent++;
    await saveSent(tick, campaign, match, res.id);
    await recordApplication({ ...match, status: 'sent' }, job, campaign).catch((e: Error) => {
      logError('send', 'sent, but the log was not updated', e);
    });
    return 'sent';
  }

  logWarn('send', `campaign ${campaign.id}: ${res.detail}`);
  if (res.kind === 'not_sent') {
    // claimed_at stays, so the try still counts towards today
    await putBack('Gmail did not take this email. We will try again.');
    if (res.fault === 'account') await closeConnection(db, p.conn, 'error', 'Gmail refused to send from this account.');
    if (res.fault === 'setup') tick.setupProblems.add(res.detail);
    note(tick, campaign.id, res.detail);
    return 'stop';
  }
  result.failed++;
  if (res.kind === 'bad_message') {
    await settle({ status: 'failed', error: 'Gmail refused this email. It was not sent.' });
    return 'next';
  }
  await settle({ status: 'failed', error: UNKNOWN_RESULT });
  note(tick, campaign.id, res.detail);
  return 'stop';
}

/** The email has left. If this cannot be saved the row stays on 'sending' and is later closed, never sent again. */
async function saveSent(tick: Tick, campaign: Campaign, match: JobMatch, gmailId: string | null): Promise<void> {
  let failure = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 300 * attempt));
    const { error } = await tick.db
      .from('job_matches')
      .update({ status: 'sent', sent_at: new Date().toISOString(), gmail_message_id: gmailId, error: null })
      .eq('id', match.id)
      .in('status', ['sending', 'failed']);
    failure = error?.message ?? '';
    if (!failure) break;
  }
  if (failure) throw new Error(`Email ${match.id} was sent but not saved: ${failure}`);

  if (!campaign.first_sent_at) {
    const first = tick.now.toISOString();
    const { error } = await tick.db.from('campaigns').update({ first_sent_at: first }).eq('id', campaign.id).is('first_sent_at', null);
    if (error) throw new Error(`First send date: ${error.message}`);
    campaign.first_sent_at = first;
  }
}

async function loadResume(tick: Tick, path: string): Promise<Resume | string> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 10_000);
  });
  const res = await Promise.race([tick.db.storage.from('resumes').download(path), timeout]);
  clearTimeout(timer);
  if (!res?.data) return 'The resume file could not be downloaded.';
  const bytes = new Uint8Array(await res.data.arrayBuffer());
  const type = resumeType(bytes);
  if (!type || bytes.length > MAX_RESUME_BYTES) return 'The resume file is not a PDF or Word file under 5 MB.';
  return { bytes, ...type };
}

async function customerName(db: SupabaseClient, campaign: Campaign): Promise<string> {
  const [{ data: profile }, { data: plan }] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', campaign.user_id).maybeSingle(),
    db.from('service_fulfillments').select('intake_data').eq('id', campaign.fulfillment_id).maybeSingle(),
  ]);
  const intake = (plan?.intake_data ?? {}) as { full_name?: string };
  return String(intake.full_name || profile?.full_name || '').trim().slice(0, 100);
}

/** Many bounces hurt the customer's own Gmail, so the campaign stops until someone has looked. */
async function stopForBounces(tick: Tick, campaign: Campaign): Promise<boolean> {
  const bounced = await countMatches(tick.db, campaign.id, { channel: 'email', outcome: 'bounced' });
  if (bounced < MIN_BOUNCES) return false;
  const sent = await countMatches(tick.db, campaign.id, { channel: 'email', status: 'sent' });
  if (bounced <= sent * BOUNCE_SHARE) return false;

  const reason = `We stopped sending because ${bounced} of ${sent} emails could not be delivered. This protects your Gmail account. Our team is checking it.`;
  const stopped = must(
    await tick.db.from('campaigns').update({ status: 'stopped', stop_reason: reason }).eq('id', campaign.id).eq('status', 'running').select('id'),
    'Campaign stop',
  );
  note(tick, campaign.id, 'stopped, too many emails came back');
  // Only the run that made the change tells the team
  if (stopped?.length) {
    await tick.alert('A campaign was stopped: too many emails came back', [`Campaign: ${campaign.id}`, `Came back: ${bounced} of ${sent} sent`]);
  }
  return true;
}

/** The plan counts emails sent and ready-to-apply links given to the customer. */
async function finishAtTarget(tick: Tick, campaign: Campaign): Promise<boolean> {
  const { count, error } = await tick.db
    .from('job_matches')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaign.id)
    .or('status.in.(sent,applied),and(channel.eq.link,shown_on.not.is.null)');
  if (error || count === null) throw new Error(`Target: ${error?.message || 'no count'}`);
  if (count < campaign.target) return false;
  must(await tick.db.from('campaigns').update({ status: 'done' }).eq('id', campaign.id).eq('status', 'running').select('id'), 'Campaign end');
  note(tick, campaign.id, 'reached its target');
  return true;
}
