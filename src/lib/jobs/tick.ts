import { AiAnswerError, AiUnavailableError, createAsk, isAiConfigured, type AiUsage, type Ask } from '../ai/client';
import { ANSWER_BATCH, customerBlock, SCORE_BATCH, scoreJobs, givenAnswers, writeAnswers, writeEmail, type Customer, type JobText } from '../ai/write';
import { companyEmailsOpen, JOBS_PLAN } from '../../config/brand';
import { alertTeam } from '../alerts';
import type { Campaign } from '../apply/types';
import { createAdminSupabase } from '../supabase/server';
import { allBoards } from './boards';
import { addTurns, closeStale, must, readDetails, refreshBoards, setTurn, takeTurn, type Db } from './ingest';
import { istDate, ruleReason, ruleScore, type PoolJob } from './match';
import { clearlyFits } from './roles';
import { LINKS_PER_DAY_ALONE, Plan, type SeenMatch } from './plan';
import type { Board, Fetch } from './sources';

export const MIN_SCORE = 65;
/** error text of a match row that only remembers "the AI already said no". It is not something the customer did. */
export const LOW_MATCH = 'low_match';

const BUDGET_MS = 48_000;
/** A run that died gives its campaign back after this long. Longer than any run can take. */
const TURN_MS = 120_000;
/** Nothing left to match: look again after this long. */
const IDLE_MS = 30 * 60_000;
const POOL_FIELDS = 'id, source, title, company, company_key, location, remote, min_years, max_years, apply_url, apply_email, posted_at, created_at';

export interface TickResult {
  fetched: number;
  matched: number;
  written: number;
  notes: string[];
}

export interface TickOptions {
  db: Db;
  fetch: Fetch;
  /** null = AI is not set up */
  ask: Ask | null;
  boards: Board[];
  /** Whether jobs with an address may become emails. Follows the switch in brand.ts when left out. */
  emails?: boolean;
  now?: Date;
  budgetMs?: number;
  /** Tests only: work on these campaigns, and leave everyone else's rows alone */
  onlyCampaigns?: string[];
}

export async function runJobsTick(): Promise<TickResult> {
  const db = createAdminSupabase();
  if (!db) return { fetched: 0, matched: 0, written: 0, notes: ['The database is not set up, so nothing was done.'] };
  const { boards, bad } = allBoards();
  const usage: AiUsage = { input: 0, cached: 0, output: 0 };
  const res = await runTick({ db, fetch, ask: isAiConfigured() ? createAsk(usage) : null, boards });
  if (bad.length) res.notes.push(`JOB_BOARDS has entries we could not read: ${bad.join(', ')}`);
  if (usage.output) res.notes.push(`AI tokens used: ${usage.input} in, ${usage.cached} from cache, ${usage.output} out.`);
  return res;
}

export async function runTick(o: TickOptions): Promise<TickResult> {
  const start = Date.now();
  const end = start + (o.budgetMs ?? BUDGET_MS);
  const res: TickResult = { fetched: 0, matched: 0, written: 0, notes: [] };
  const note = (e: unknown) => res.notes.push((e as Error).message);

  const feeds = async () => {
    // A feed may take 20 seconds to answer, so the last one starts well before the end
    const r = await refreshBoards(o.db, o.boards, end - 22_000, o.fetch);
    res.fetched = r.fetched;
    if (r.boards) res.notes.push(`Read ${r.boards} job boards.`);
    if (r.failed.length) res.notes.push(`${r.failed.length} boards did not answer and will be tried again: ${r.failed.slice(0, 5).join(', ')}`);
    const n = await readDetails(o.db, end - 11_000, o.fetch);
    if (n) res.notes.push(`Read the text of ${n} jobs.`);
    if (!o.onlyCampaigns) await closeStale(o.db);
  };
  const matching = async () => {
    if (!o.ask) {
      res.notes.push('ANTHROPIC_API_KEY is not set, so jobs were matched by role, city and years only and no emails were written.');
    }
    await matchCampaigns(o, o.ask, end, res);
  };
  await Promise.all([feeds().catch(note), matching().catch(note)]);
  return res;
}

async function matchCampaigns(o: TickOptions, ask: Ask | null, end: number, res: TickResult): Promise<void> {
  const { db } = o;
  let q = db.from('campaigns').select('*').in('status', ['running', 'setup']).not('resume_approved_at', 'is', null).not('resume_text', 'is', null).limit(1000);
  if (o.onlyCampaigns) q = q.in('id', o.onlyCampaigns);
  const campaigns = ((must(await q, 'read campaigns') ?? []) as Campaign[]).filter((c) => c.resume_text?.trim() && c.roles.length);
  if (!campaigns.length) return;
  await addTurns(db, '_campaign', campaigns.map((c) => c.id));
  campaigns.sort(() => Math.random() - 0.5);

  // Read once and only when a campaign needs it
  const maxYears = Math.max(...campaigns.map((c) => Number(c.experience_years)));
  let pool: Promise<PoolJob[]> | undefined;
  const getPool = () => (pool ??= readPool(db, maxYears));

  let stop = false;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let c = campaigns.shift(); c && !stop && Date.now() < end - 10_000; c = campaigns.shift()) {
        const now = new Date();
        if (!(await takeTurn(db, '_campaign', c.id, new Date(now.getTime() - TURN_MS), now))) continue;
        let idle = false;
        try {
          idle = await workOn(db, ask, c, getPool, end, o.now ?? new Date(), res, o.emails ?? companyEmailsOpen);
        } catch (e) {
          if (e instanceof AiUnavailableError) stop = true;
          if (!res.notes.includes((e as Error).message)) res.notes.push((e as Error).message);
        } finally {
          await setTurn(db, '_campaign', c.id, idle ? new Date(Date.now() + IDLE_MS - TURN_MS) : new Date(0)).catch(() => undefined);
        }
      }
    }),
  );
}

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = (must(await page(from, from + 999), what) ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export const readPool = (db: Db, maxYears: number) =>
  readAll<PoolJob>((a, b) => db.from('jobs').select(POOL_FIELDS).eq('closed', false).neq('description', '').or(`min_years.is.null,min_years.lte.${maxYears + 0.5}`).order('id').range(a, b), 'read jobs').then((rows) =>
    rows.map((j) => ({ ...j, min_years: j.min_years === null ? null : Number(j.min_years), max_years: j.max_years === null ? null : Number(j.max_years) })),
  );

/** Fills one campaign up to its limits. Returns true when there is nothing more to do for now. */
async function workOn(db: Db, ask: Ask | null, c: Campaign, getPool: () => Promise<PoolJob[]>, end: number, now: Date, res: TickResult, emailing: boolean): Promise<boolean> {
  c = { ...c, experience_years: Number(c.experience_years) };
  const profile = must(await db.from('profiles').select('full_name').eq('id', c.user_id).maybeSingle(), 'read profile');
  const who: Customer = { name: String(profile?.full_name ?? '').trim(), roles: c.roles, locations: c.locations, experienceYears: c.experience_years, answers: c.answers ?? {}, resume: c.resume_text! };
  const shared = customerBlock(who);
  const left = () => end - Date.now();
  const timeout = () => Math.max(4000, Math.min(25_000, left() - 1500));

  // A written email for a job that closed must not sit in the buffer
  const dead = must(await db.from('job_matches').select('id, jobs!inner(closed)').eq('campaign_id', c.id).eq('channel', 'email').in('status', ['found', 'ready']).eq('jobs.closed', true), 'closed jobs') ?? [];
  if (dead.length) must(await db.from('job_matches').update({ status: 'skipped', error: 'This job closed before we could apply.' }).in('id', dead.map((d) => d.id)).in('status', ['found', 'ready']), 'skip closed jobs');

  // First finish what an earlier run started
  if (ask) await writeFound(db, ask, c, who, shared, now, left, timeout, res);

  const matches = await readAll<SeenMatch>((a, b) => db.from('job_matches').select('id, job_id, company_key, channel, status, to_email, shown_on, created_at, sent_at').eq('campaign_id', c.id).order('id').range(a, b), 'read matches');
  if (await endPlan(db, c, matches, now)) return true;
  if (matches.filter((m) => m.status !== 'skipped' && m.status !== 'failed').length >= c.target) return true;
  if (!ask) return matchByRules(db, c, matches, getPool, now, res);
  // Without Gmail, or before emailing companies is open, nothing can be emailed, so those jobs are shown as links when they have a page
  const gmail = must(await db.from('gmail_connections').select('user_id').eq('user_id', c.user_id).eq('status', 'active').limit(1), 'read Gmail status') ?? [];
  const pool = emailing && gmail.length ? await getPool() : (await getPool()).filter((j) => j.apply_url).map((j) => ({ ...j, apply_email: null }));
  const emails = [...new Set(pool.flatMap((j) => (j.apply_email ? [j.apply_email.toLowerCase()] : [])))];
  const blocked = new Set<string>();
  for (let i = 0; i < emails.length; i += 100) for (const r of must(await db.from('do_not_email').select('email').in('email', emails.slice(i, i + 100)), 'read do-not-email list') ?? []) blocked.add(r.email as string);
  const plan = new Plan(c, matches, pool, blocked, now);

  while (left() > 14_000) {
    const need = plan.needEmails + plan.needLinks;
    const list = need ? plan.shortlist(pool, Math.min(SCORE_BATCH * 3, Math.max(SCORE_BATCH, need * 2))) : [];
    if (!list.length) return true;
    const text = new Map((must(await db.from('jobs').select('id, description').in('id', list.map((j) => j.id)), 'read job text') ?? []).map((r) => [r.id as string, r.description as string]));
    const batches = Array.from({ length: Math.ceil(list.length / SCORE_BATCH) }, (_, i) => list.slice(i * SCORE_BATCH, (i + 1) * SCORE_BATCH));
    const scored = await Promise.all(batches.map((b) => scoreJobs(ask, shared, b.map((j): JobText => ({ ...j, description: text.get(j.id) ?? '' })), timeout()).catch((e) => {
      if (e instanceof AiAnswerError) return b.map(() => null);
      throw e;
    })));

    const results = batches.flatMap((b, i) => b.map((job, k) => ({ job, s: scored[i][k] }))).sort((a, b) => (b.s?.score ?? 0) - (a.s?.score ?? 0));
    let added = 0;
    for (const { job, s } of results) {
      if (!s) {
        plan.skip(job); // no answer this time: leave it for a later run
        continue;
      }
      const base = { campaign_id: c.id, user_id: c.user_id, job_id: job.id, company_key: job.company_key, score: s.score, reason: s.reason };
      if (s.score < MIN_SCORE) {
        plan.skip(job);
        must(await db.from('job_matches').upsert({ ...base, channel: job.apply_email ? 'email' : 'link', status: 'skipped', error: LOW_MATCH }, { onConflict: 'campaign_id,job_id', ignoreDuplicates: true }), 'save low match');
        continue;
      }
      const channel = plan.channelFor(job);
      if (!channel) continue;
      const ins = await db.from('job_matches').insert({ ...base, channel, status: 'found', to_email: channel === 'email' ? job.apply_email : null });
      // 23505: another run or an earlier email already uses this job or address
      if (ins.error && ins.error.code !== '23505') throw new Error(`save match: ${ins.error.message}`);
      if (ins.error) {
        plan.skip(job);
        continue;
      }
      plan.add(job, channel);
      added++;
      res.matched++;
    }
    if (added) await writeFound(db, ask, c, who, shared, now, left, timeout, res);
  }
  return false;
}

/** Links only, chosen by title, place and years. A few each day, so there is something new for most of the plan. */
async function matchByRules(db: Db, c: Campaign, matches: SeenMatch[], getPool: () => Promise<PoolJob[]>, now: Date, res: TickResult): Promise<boolean> {
  // Today's list is full, so the jobs need not be read again
  if (matches.filter((m) => m.shown_on === istDate(now)).length >= LINKS_PER_DAY_ALONE) return true;
  const pool = (await getPool()).filter((j) => j.apply_url && clearlyFits(c.roles, j.title)).map((j) => ({ ...j, apply_email: null }));
  const plan = new Plan(c, matches, pool, new Set(), now, LINKS_PER_DAY_ALONE);
  for (const job of plan.shortlist(pool, LINKS_PER_DAY_ALONE * 3)) {
    if (plan.channelFor(job) !== 'link') continue;
    const ins = await db.from('job_matches').insert({
      campaign_id: c.id, user_id: c.user_id, job_id: job.id, company_key: job.company_key, channel: 'link', status: 'ready',
      score: ruleScore(c, job, now), reason: ruleReason(c, job), answers: givenAnswers(c.answers ?? {}), shown_on: plan.today,
    });
    // 23505: another run added it first
    if (ins.error && ins.error.code !== '23505') throw new Error(`save match: ${ins.error.message}`);
    plan.add(job, 'link');
    if (!ins.error) res.matched++;
  }
  return true;
}

/** The plan runs for 30 days from its first list. A customer who got too few jobs is owed a second rewrite, so the team hears about it. */
async function endPlan(db: Db, c: Campaign, matches: SeenMatch[], now: Date): Promise<boolean> {
  const shown = matches.flatMap((m) => (m.channel === 'link' && m.shown_on ? [m.shown_on] : [])).sort();
  // Nothing found yet: the days run from the approval of the resume, or the plan would never end
  const first = shown[0] ?? (c.resume_approved_at ? istDate(new Date(c.resume_approved_at)) : null);
  if (!first || Date.parse(istDate(now)) - Date.parse(first) < JOBS_PLAN.days * 86_400_000) return false;
  const ended = must(await db.from('campaigns').update({ status: 'done' }).eq('id', c.id).in('status', ['running', 'setup']).select('id'), 'end plan') as unknown[] | null;
  if (ended?.length && shown.length < JOBS_PLAN.promisedJobs) {
    await alertTeam(`A customer is owed a second rewrite`, [`We found ${shown.length} matched jobs in ${JOBS_PLAN.days} days, under the ${JOBS_PLAN.promisedJobs} we promise.`, `Plan: ${c.id.slice(0, 8)}, for ${c.roles.join(', ')}.`, 'Email them and ask which role the second rewrite should be for.']);
  }
  return true;
}

type FoundRow = { id: string; channel: 'email' | 'link'; jobs: JobText };

/** Writes the email or the form answers for every match that has none yet. */
async function writeFound(db: Db, ask: Ask, c: Campaign, who: Customer, shared: string, now: Date, left: () => number, timeout: () => number, res: TickResult): Promise<void> {
  const rows = (must(await db.from('job_matches').select('id, channel, jobs!inner(title, company, location, description)').eq('campaign_id', c.id).eq('status', 'found').order('score', { ascending: false }).limit(200), 'read new matches') ?? []) as unknown as FoundRow[];
  const save = async (id: string, change: Record<string, unknown>) => {
    // The AI takes a while. Text from a resume that was changed meanwhile is thrown away and written again later.
    const fresh = must(await db.from('campaigns').select('resume_path').eq('id', c.id).maybeSingle(), 'read resume');
    if (fresh?.resume_path !== c.resume_path) return false;
    // Only while still "found", so a change made meanwhile by the customer or another run stays
    const done = must(await db.from('job_matches').update(change).eq('id', id).eq('status', 'found').select('id'), 'save text');
    return Boolean(done?.length);
  };
  const links = rows.filter((r) => r.channel === 'link');
  const jobs: (() => Promise<void>)[] = rows.filter((r) => r.channel === 'email').map((r) => async () => {
    try {
      const mail = await writeEmail(ask, who, shared, r.jobs, timeout());
      if (await save(r.id, { status: 'ready', subject: mail.subject, body: mail.body, error: null })) res.written++;
    } catch (e) {
      if (!(e instanceof AiAnswerError)) throw e;
      await save(r.id, { status: 'skipped', error: e.message.slice(0, 500) });
    }
  });
  for (let i = 0; i < links.length; i += ANSWER_BATCH) {
    const batch = links.slice(i, i + ANSWER_BATCH);
    jobs.push(async () => {
      const answers = await writeAnswers(ask, who, shared, batch.map((r) => r.jobs), timeout()).catch((e) => {
        if (e instanceof AiAnswerError) return null;
        throw e;
      });
      // The link is useful on its own, so it is shown even when the AI had no good answer
      for (const [k, r] of batch.entries()) if (await save(r.id, { status: 'ready', answers: answers?.[k] ?? givenAnswers(who.answers), shown_on: istDate(now) })) res.written++;
    });
  }
  let failed: unknown;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let job = jobs.shift(); job && !failed && left() > 6000; job = jobs.shift()) await job().catch((e) => (failed = e));
    }),
  );
  if (failed) throw failed;
}
