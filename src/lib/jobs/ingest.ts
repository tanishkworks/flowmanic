import type { createAdminSupabase } from '../supabase/server';
import { boardKey, fetchBoard, MAX_MIN_YEARS, smartRecruitersDetail, type Board, type Fetch, type FetchResult, type JobRow } from './sources';

export type Db = NonNullable<ReturnType<typeof createAdminSupabase>>;

const HOUR = 3_600_000;
export const REFRESH_MS = 8 * HOUR;
const RETRY_MS = HOUR;
const STALE_MS = 72 * HOUR;
/** Imported jobs have no feed that says they closed, so they get a month. */
const IMPORT_STALE_MS = 30 * 24 * HOUR;

export function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

/**
 * Turns, so two runs at the same moment never do the same work. A turn is one row in jobs whose source starts
 * with "_". It is always closed, so it can never be matched. last_seen_at says when it was last taken.
 */
export type TurnKind = '_board' | '_campaign';
const EPOCH = new Date(0).toISOString();

export async function addTurns(db: Db, kind: TurnKind, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 200) {
    const batch = ids.slice(i, i + 200).map((id) => ({ source: kind, source_id: id, title: 'Internal marker', company: '-', company_key: '-', closed: true, last_seen_at: EPOCH }));
    must(await db.from('jobs').upsert(batch, { onConflict: 'source,source_id', ignoreDuplicates: true }), 'add turns');
  }
}

/** true for exactly one caller, when nobody took this turn after freeBefore. */
export async function takeTurn(db: Db, kind: TurnKind, id: string, freeBefore: Date, now = new Date()): Promise<boolean> {
  const got = must(await db.from('jobs').update({ last_seen_at: now.toISOString() }).eq('source', kind).eq('source_id', id).lt('last_seen_at', freeBefore.toISOString()).select('id'), 'take turn');
  return Boolean(got?.length);
}

export async function setTurn(db: Db, kind: TurnKind, id: string, takenAt: Date): Promise<void> {
  must(await db.from('jobs').update({ last_seen_at: takenAt.toISOString() }).eq('source', kind).eq('source_id', id), 'set turn');
}

/** Boards that are due, the longest-waiting first. */
export async function dueBoards(db: Db, boards: Board[], now: Date): Promise<Board[]> {
  await addTurns(db, '_board', boards.map(boardKey));
  const rows = must(await db.from('jobs').select('source_id').eq('source', '_board').lt('last_seen_at', new Date(now.getTime() - REFRESH_MS).toISOString()).order('last_seen_at').limit(1000), 'due boards') ?? [];
  const byKey = new Map(boards.map((b) => [boardKey(b), b]));
  return rows.flatMap((r) => byKey.get(r.source_id as string) ?? []);
}

/** Saves one successful fetch. Only a complete list may close the jobs that are missing from it. */
export async function saveJobs(db: Db, source: string, result: FetchResult, at: Date): Promise<void> {
  const seen = { last_seen_at: at.toISOString(), closed: false };
  const full = result.jobs.filter((j) => j.description !== undefined);
  const listed = result.jobs.filter((j) => j.description === undefined);
  for (let i = 0; i < full.length; i += 100) {
    must(await db.from('jobs').upsert(full.slice(i, i + 100).map((j) => ({ ...j, ...seen })), { onConflict: 'source,source_id' }), `save ${source}`);
  }
  // Jobs without text yet: add new ones, and never overwrite what the detail page already gave
  for (let i = 0; i < listed.length; i += 100) {
    const batch = listed.slice(i, i + 100);
    must(await db.from('jobs').upsert(batch.map((j) => ({ ...j, ...seen })), { onConflict: 'source,source_id', ignoreDuplicates: true }), `save ${source}`);
    must(await db.from('jobs').update(seen).eq('source', source).in('source_id', batch.map((j) => j.source_id)).or(`min_years.is.null,min_years.lte.${MAX_MIN_YEARS}`), `refresh ${source}`);
  }
  if (result.complete) must(await db.from('jobs').update({ closed: true }).eq('source', source).eq('closed', false).lt('last_seen_at', at.toISOString()), `close ${source}`);
}

export interface FetchReport {
  fetched: number;
  boards: number;
  failed: string[];
}

/** Reads boards that are due until the deadline. A board that fails is tried again in an hour and closes nothing. */
export async function refreshBoards(db: Db, boards: Board[], deadline: number, f: Fetch, workers = 5): Promise<FetchReport> {
  const report: FetchReport = { fetched: 0, boards: 0, failed: [] };
  const queue = await dueBoards(db, boards, new Date());
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let b = queue.shift(); b && Date.now() < deadline; b = queue.shift()) {
        const key = boardKey(b);
        const at = new Date();
        try {
          if (!(await takeTurn(db, '_board', key, new Date(at.getTime() - REFRESH_MS), at))) continue;
          const result = await fetchBoard(b, f);
          await saveJobs(db, b.ats === 'adzuna' ? 'adzuna:in' : key, result, at);
          report.fetched += result.jobs.length;
          report.boards++;
        } catch (e) {
          report.failed.push(`${key} (${(e as Error).message.slice(0, 80)})`);
          await setTurn(db, '_board', key, new Date(at.getTime() - REFRESH_MS + RETRY_MS)).catch(() => undefined);
        }
      }
    }),
  );
  return report;
}

/** Reads the text of SmartRecruiters jobs, whose list does not have it. */
export async function readDetails(db: Db, deadline: number, f: Fetch, workers = 4, gapMs = 420): Promise<number> {
  const rows = must(await db.from('jobs').select('id, source, source_id, title').like('source', 'smartrecruiters:%').eq('closed', false).eq('description', '').order('posted_at', { ascending: false, nullsFirst: false }).limit(300), 'jobs without text') ?? [];
  // Mixed order, so one job that keeps failing never blocks the rest and two runs rarely meet
  rows.sort(() => Math.random() - 0.5);
  let done = 0;
  let failures = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let r = rows.shift(); r && Date.now() < deadline && failures < 5; r = rows.shift()) {
        // Their documented limit is 10 requests a second, so each worker leaves a gap
        const next = new Promise((ok) => setTimeout(ok, gapMs));
        try {
          const d = await smartRecruitersDetail(r.source as string, r.source_id as string, r.title as string, f);
          const change: Partial<JobRow> & { closed?: boolean } = d === 'gone' ? { closed: true } : d === 'skip' ? { closed: true, min_years: 99, description: r.title as string } : d;
          must(await db.from('jobs').update(change).eq('id', r.id), 'save job text');
          done++;
        } catch {
          failures++;
        }
        await next;
      }
    }),
  );
  return done;
}

/** Closes jobs nobody has seen for three days, for example from a board that was taken off the list. */
export async function closeStale(db: Db, now = new Date()): Promise<void> {
  must(await db.from('jobs').update({ closed: true }).eq('closed', false).neq('source', 'admin').lt('last_seen_at', new Date(now.getTime() - STALE_MS).toISOString()), 'close old jobs');
  must(await db.from('jobs').update({ closed: true }).eq('closed', false).eq('source', 'admin').lt('last_seen_at', new Date(now.getTime() - IMPORT_STALE_MS).toISOString()), 'close old imports');
}
