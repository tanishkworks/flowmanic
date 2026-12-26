import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { dailyLimit, minutesLeft, sendTick, tickQuota, type SendTickOptions } from '../src/lib/apply/sender';
import { recordOutcome } from '../src/lib/apply/record';
import { disconnectGmail, getGmailStatus } from '../src/lib/gmail/connection';
import { seal } from '../src/lib/gmail/crypto';

test('daily limit grows from 10 to 40 by calendar days in India', () => {
  const first = '2026-01-05T18:00:00Z'; // 23:30 in India
  assert.equal(dailyLimit(null), 10);
  assert.equal(dailyLimit('nonsense'), 10);
  assert.equal(dailyLimit(first, new Date('2026-01-05T18:20:00Z')), 10);
  assert.equal(dailyLimit(first, new Date('2026-01-05T18:40:00Z')), 13, 'the next day has begun in India');
  assert.ok(dailyLimit(first, new Date('2026-01-14T10:00:00Z')) < 40, 'day 9');
  assert.equal(dailyLimit(first, new Date('2026-01-15T10:00:00Z')), 40, 'day 10');
  assert.equal(dailyLimit(first, new Date('2027-01-15T10:00:00Z')), 40);
  assert.equal(dailyLimit(first, new Date('2026-01-01T10:00:00Z')), 10, 'a clock that is behind');
});

test('sending hours are 09:30 to 18:30 in India, Monday to Friday', () => {
  assert.equal(minutesLeft(new Date('2026-01-05T03:59:59Z')), 0);
  assert.equal(minutesLeft(new Date('2026-01-05T04:00:00Z')), 540);
  assert.equal(minutesLeft(new Date('2026-01-05T12:59:00Z')), 1);
  assert.equal(minutesLeft(new Date('2026-01-05T13:00:00Z')), 0);
  assert.equal(minutesLeft(new Date('2026-01-03T06:00:00Z')), 0, 'Saturday');
  assert.equal(minutesLeft(new Date('2026-01-04T06:00:00Z')), 0, 'Sunday');
});

test('a day of runs spreads the emails and never goes over', () => {
  for (const limit of [10, 25, 40]) {
    let left = limit;
    let morning = 0;
    for (let m = 540; m > 0; m -= 10) {
      const n = tickQuota(left, m, (m * 7919) % 100 / 100);
      assert.ok(n <= 3 && n <= left);
      left -= n;
      if (m > 270) morning += n;
    }
    assert.ok(left <= 1, `${limit}: ${left} left`);
    assert.ok(morning > limit * 0.25 && morning < limit * 0.75, `${limit}: ${morning} before 14:00`);
  }
  assert.equal(tickQuota(40, 10, 0), 3);
  assert.equal(tickQuota(0, 100, 0), 0);
});

// ---------- Against the local test database. Skipped when its settings are absent. ----------

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
// Never against a real project
const skip = !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url) || !key;

const PDF = Buffer.from('%PDF-1.7 test resume');
const users: string[] = [];
const jobIds: string[] = [];
let db: SupabaseClient;
let resumeBody: Uint8Array = PDF;

/** The real client for the database. Only the resume download is answered here. */
function client(): SupabaseClient {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const target = String(input instanceof Request ? input.url : input);
        if (target.includes('/storage/v1/object')) return new Response(new Uint8Array(resumeBody));
        return fetch(input, init);
      },
    },
  });
}

before(() => {
  if (skip) return;
  process.env.GMAIL_TOKEN_KEY = randomBytes(32).toString('base64');
  process.env.GOOGLE_CLIENT_ID = 'client';
  process.env.GOOGLE_CLIENT_SECRET = 'secret';
  process.env.INBOUND_REPLY_DOMAIN = 'in.example.com';
  // The reply address is used only when replies can be read. Alerts are faked in every run, so this key sends nothing.
  process.env.RESEND_API_KEY = 're_test';
  process.env.RESEND_WEBHOOK_SECRET = 'whsec_test';
  db = client();
});

after(async () => {
  if (skip) return;
  for (const id of users) await db.from('profiles').delete().eq('id', id);
  if (jobIds.length) await db.from('jobs').delete().in('id', jobIds);
});

async function ok<T>(q: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
}

interface Setup {
  emails?: number;
  firstSentAt?: string | null;
  target?: number;
  userId?: string;
  gmail?: string;
}

async function makeUser(gmail = `t-${randomUUID()}@gmail.example`): Promise<string> {
  const res = await fetch(`${url}/auth/v1/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify({ email: `t-${randomUUID()}@example.com`, password: 'x', data: { full_name: 'Asha Rao' } }),
  });
  const { user } = (await res.json()) as { user: { id: string } };
  users.push(user.id);
  await ok(db.from('profiles').upsert({ id: user.id, full_name: 'Asha Rao' }).select());
  await ok(db.from('gmail_connections').insert({ user_id: user.id, gmail_address: gmail, refresh_token_enc: seal(`token-${user.id}`, user.id) }).select());
  return user.id;
}

async function makeCampaign(o: Setup = {}) {
  const userId = o.userId ?? (await makeUser(o.gmail));
  const [plan] = (await ok(
    db.from('service_fulfillments').insert({ user_id: userId, service_type: 'auto_apply_400', applications_target: 400 }).select(),
  )) as { id: string }[];
  const [campaign] = (await ok(
    db
      .from('campaigns')
      .insert({
        user_id: userId,
        fulfillment_id: plan.id,
        status: 'running',
        resume_path: `${userId}/uploads/r.pdf`,
        resume_approved_at: new Date().toISOString(),
        first_sent_at: o.firstSentAt ?? null,
        target: o.target ?? 400,
      })
      .select(),
  )) as { id: string }[];
  const n = o.emails ?? 1;
  const tag = randomUUID().slice(0, 8);
  const jobs = (await ok(
    db
      .from('jobs')
      .insert(
        Array.from({ length: n }, (_, i) => ({
          source: 'test',
          source_id: `${tag}-${i}`,
          title: 'Analyst',
          company: `Test ${tag} ${i}`,
          company_key: `test${tag}${i}`,
          apply_email: `hr-${tag}-${i}@example.com`,
          email_evidence: 'test',
        })),
      )
      .select(),
  )) as { id: string; apply_email: string; company_key: string }[];
  jobIds.push(...jobs.map((j) => j.id));
  await ok(
    db
      .from('job_matches')
      .insert(
        jobs.map((j, i) => ({
          campaign_id: campaign.id,
          user_id: userId,
          job_id: j.id,
          company_key: j.company_key,
          score: 90 - (i % 50),
          channel: 'email',
          status: 'ready',
          to_email: j.apply_email,
          subject: `Application ${i}`,
          body: 'Hello',
        })),
      )
      .select(),
  );
  return { id: campaign.id, userId, planId: plan.id, jobs };
}

/** A pretend Google. Records who was written to. */
function google(answer: () => Response | Promise<Response> = () => Response.json({ id: `g-${randomUUID()}` }), refresh?: (token: string) => Response) {
  const to: string[] = [];
  const raw: string[] = [];
  const doFetch = (async (target: string, init: RequestInit) => {
    if (target.startsWith('https://oauth2.googleapis.com/token')) {
      const token = new URLSearchParams(String(init.body)).get('refresh_token')!;
      return refresh ? refresh(token) : Response.json({ access_token: 'access' });
    }
    if (target.startsWith('https://oauth2.googleapis.com/revoke')) return new Response('{}');
    assert.ok(target.startsWith('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send'), target);
    raw.push(String(init.body));
    to.push(/^To: (.*)\r$/m.exec(String(init.body))![1]);
    await new Promise((r) => setTimeout(r, 5));
    return answer();
  }) as unknown as typeof fetch;
  return { to, raw, fetch: doFetch };
}

/** The coming Monday at `minutes` before closing time, so the test works on any day. */
function monday(minutes = 10): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7));
  d.setUTCHours(13, 0, 0, 0);
  return new Date(d.getTime() - minutes * 60_000);
}

const run = (campaigns: string[], g: { fetch: typeof fetch }, more: SendTickOptions = {}) =>
  sendTick({ now: monday(), db: client(), fetch: g.fetch, onlyCampaigns: campaigns, random: () => 0, alert: async () => {}, ...more });

const matches = async (id: string) =>
  (await ok(db.from('job_matches').select('*').eq('campaign_id', id).order('created_at'))) as {
    id: string;
    status: string;
    error: string | null;
    claimed_at: string | null;
    sent_at: string | null;
    gmail_message_id: string | null;
    reply_token: string;
    to_email: string;
    outcome: string;
  }[];
const statuses = async (id: string) => (await matches(id)).map((m) => m.status).sort();
const campaignRow = async (id: string) =>
  (await ok(db.from('campaigns').select('*').eq('id', id).single())) as { status: string; stop_reason: string | null; first_sent_at: string | null };

test('first email goes out, is recorded and starts the clock', { skip }, async () => {
  const c = await makeCampaign({ emails: 3 });
  const g = google();
  const res = await run([c.id], g, { now: monday(500), random: () => 0.99 });
  assert.equal(res.sent, 1);
  const sent = (await matches(c.id)).find((m) => m.status === 'sent')!;
  assert.ok(sent.sent_at && sent.gmail_message_id);
  assert.match(g.raw[0], new RegExp(`Reply-To: r-${sent.reply_token}@in.example.com`));
  assert.match(g.raw[0], /filename="Asha-Rao-Resume.pdf"/);
  assert.match(g.raw[0], /^From: "Asha Rao" </);
  assert.ok((await campaignRow(c.id)).first_sent_at);
  const plan = await ok(db.from('service_fulfillments').select('status, applications_completed').eq('id', c.planId).single());
  assert.deepEqual(plan, { status: 'in_progress', applications_completed: 1 });
  const log = (await ok(db.from('job_applications_log').select('platform, status').eq('fulfillment_id', c.planId))) as unknown[];
  assert.deepEqual(log, [{ platform: 'Email', status: 'applied' }]);
});

test('nothing goes out outside working hours, for paused campaigns or after a disconnect', { skip }, async () => {
  const c = await makeCampaign();
  const g = google();
  await run([c.id], g, { now: new Date(monday().getTime() + 3_600_000) });
  await ok(db.from('campaigns').update({ status: 'paused' }).eq('id', c.id).select());
  await run([c.id], g);
  await ok(db.from('campaigns').update({ status: 'running' }).eq('id', c.id).select());
  assert.deepEqual(await disconnectGmail(db, c.userId, g.fetch), { revoked: true });
  await run([c.id], g);
  assert.deepEqual(g.to, []);
  assert.deepEqual(await statuses(c.id), ['ready']);
  assert.deepEqual(await getGmailStatus(c.userId), { connected: false, address: null, needsReconnect: false });
});

test('runs at the same moment never send twice and never pass the daily cap', { skip }, async () => {
  const c = await makeCampaign({ emails: 16, firstSentAt: monday().toISOString() });
  const g = google();
  for (let i = 0; i < 4; i++) await Promise.all([run([c.id], g), run([c.id], g), run([c.id], g)]);
  assert.equal(g.to.length, 10);
  assert.equal(new Set(g.to).size, 10);
  assert.equal((await statuses(c.id)).filter((s) => s === 'sent').length, 10);
});

test('two plans on one Gmail share one daily cap and never write to the same address twice', { skip }, async () => {
  const start = monday().toISOString();
  const a = await makeCampaign({ emails: 8, firstSentAt: start });
  const b = await makeCampaign({ emails: 8, firstSentAt: start, userId: a.userId });
  const again = a.jobs[0];
  await ok(
    db.from('job_matches').insert({
      campaign_id: b.id, user_id: a.userId, job_id: again.id, company_key: again.company_key, score: 100,
      channel: 'email', status: 'ready', to_email: again.apply_email, subject: 'Again', body: 'Hello',
    }).select(),
  );
  const g = google();
  await run([a.id], g);
  for (let i = 0; i < 5; i++) await run([a.id, b.id], g);
  assert.ok(g.to.length <= 10 && g.to.length >= 9, String(g.to.length));
  assert.equal(new Set(g.to).size, g.to.length);
});

test('a lost answer is never sent again, a clear refusal is tried later', { skip }, async () => {
  const start = monday().toISOString();
  const lost = await makeCampaign({ emails: 2, firstSentAt: start });
  const g1 = google(() => Promise.reject(new DOMException('late', 'TimeoutError')));
  const r1 = await run([lost.id], g1);
  assert.equal(r1.failed, 1);
  assert.deepEqual(await statuses(lost.id), ['failed', 'ready'], 'the run stops after a lost answer');
  const g2 = google();
  await run([lost.id], g2);
  assert.ok(!g2.to.includes(g1.to[0]));

  const limited = await makeCampaign({ emails: 2, firstSentAt: start });
  const g3 = google(() => Response.json({ error: { errors: [] } }, { status: 429 }));
  const r3 = await run([limited.id], g3);
  assert.deepEqual([r3.sent, r3.failed, g3.to.length], [0, 0, 1]);
  assert.deepEqual(await statuses(limited.id), ['ready', 'ready']);
  assert.equal((await matches(limited.id)).filter((m) => m.claimed_at).length, 1, 'still counts for today');
  const g4 = google();
  await run([limited.id], g4);
  assert.deepEqual([...g4.to].sort(), limited.jobs.map((j) => j.apply_email).sort());
});

test('an email stuck on sending is closed as unknown', { skip }, async () => {
  const c = await makeCampaign({ emails: 2 });
  const [m1, m2] = await matches(c.id);
  await ok(db.from('job_matches').update({ status: 'sending', claimed_at: new Date(Date.now() - 16 * 60_000).toISOString() }).eq('id', m1.id).select());
  await ok(db.from('job_matches').update({ status: 'sending', claimed_at: new Date().toISOString() }).eq('id', m2.id).select());
  const res = await run([c.id], google(), { now: new Date('2026-01-04T06:00:00Z') });
  assert.equal(res.failed, 1);
  assert.deepEqual(await statuses(c.id), ['failed', 'sending']);
});

test("one customer's ended permission or broken resume does not stop the others", { skip }, async () => {
  const bad = await makeCampaign();
  const good = await makeCampaign();
  const g = google(undefined, (token) =>
    token === `token-${bad.userId}` ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'a' }),
  );
  const res = await run([bad.id, good.id], g);
  assert.equal(res.sent, 1);
  assert.deepEqual(await statuses(bad.id), ['ready']);
  const status = await getGmailStatus(bad.userId);
  assert.equal(status.connected, false);
  assert.equal(status.needsReconnect, true);
  const row = await ok(db.from('gmail_connections').select('status, refresh_token_enc').eq('user_id', bad.userId).single());
  assert.deepEqual(row, { status: 'revoked', refresh_token_enc: null });

  const broken = await makeCampaign();
  resumeBody = Buffer.from('{"error":"missing"}');
  const g2 = google();
  await run([broken.id], g2);
  resumeBody = PDF;
  assert.deepEqual(g2.to, []);
  assert.equal((await matches(broken.id))[0].claimed_at, null);
});

test('closed jobs, changed addresses and blocked addresses are not written to', { skip }, async () => {
  const c = await makeCampaign({ emails: 3 });
  await ok(db.from('jobs').update({ closed: true }).eq('id', c.jobs[0].id).select());
  await ok(db.from('jobs').update({ apply_email: 'other@example.com' }).eq('id', c.jobs[1].id).select());
  await ok(db.from('do_not_email').insert({ email: c.jobs[2].apply_email, reason: 'test' }).select());
  const g = google();
  await run([c.id], g);
  await db.from('do_not_email').delete().eq('email', c.jobs[2].apply_email);
  assert.deepEqual(g.to, []);
  assert.deepEqual(await statuses(c.id), ['ready', 'ready', 'skipped']);
});

test('too many bounces stop the campaign once, reaching the target ends it', { skip }, async () => {
  const c = await makeCampaign({ emails: 8 });
  const rows = await matches(c.id);
  await ok(db.from('job_matches').update({ status: 'sent' }).in('id', rows.slice(0, 7).map((m) => m.id)).select());
  for (const m of rows.slice(0, 4)) await recordOutcome(m.id, 'bounced');
  const alerts: string[] = [];
  const alert = async (s: string) => void alerts.push(s);
  const early = await run([c.id], google(() => Response.json({}, { status: 429 })), { alert });
  assert.ok(!early.skipped.some((s) => s.includes('stopped')));
  await recordOutcome(rows[4].id, 'bounced');
  const g = google();
  await Promise.all([run([c.id], g, { alert }), run([c.id], g, { alert })]);
  assert.deepEqual(g.to, []);
  const row = await campaignRow(c.id);
  assert.equal(row.status, 'stopped');
  assert.match(row.stop_reason!, /5 of 7/);
  assert.equal(alerts.length, 1);

  const small = await makeCampaign({ emails: 3, target: 2, firstSentAt: monday().toISOString() });
  const g2 = google();
  await run([small.id], g2);
  assert.equal(g2.to.length, 2);
  assert.equal((await campaignRow(small.id)).status, 'done');
});

test('outcomes: an automatic reply never undoes what the customer said', { skip }, async () => {
  const c = await makeCampaign();
  await run([c.id], google());
  const [m] = await matches(c.id);
  await recordOutcome(m.id, 'replied');
  await recordOutcome(m.id, 'interview');
  await recordOutcome(m.id, 'replied');
  await recordOutcome(m.id, 'bounced');
  assert.equal((await matches(c.id))[0].outcome, 'interview');
  const log = await ok(db.from('job_applications_log').select('status').eq('fulfillment_id', c.planId).single());
  assert.deepEqual(log, { status: 'interview' });
});
