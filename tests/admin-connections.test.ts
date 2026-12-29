import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkConnections, fromSettings, payingBy, problemsFirst, sendTestAlert, type Env, type Service } from '../src/lib/admin/connections';

const off = { googleSignIn: false };
/** Every value holds zqleak, so one search finds any leak. None of these is a real key. */
const full: Env = {
  VERCEL_ENV: 'production',
  VERCEL_GIT_COMMIT_SHA: 'a64f6ab0123456789',
  NEXT_PUBLIC_SUPABASE_URL: 'https://zqleak-db.example.test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'zqleak-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'zqleak-service',
  RESEND_API_KEY: 'zqleak-resend',
  RESEND_FROM: 'Flowmanic <zqleak@mail.example.test>',
  NOTIFICATION_EMAIL: 'zqleak-team@example.test',
  UPI_ID: 'zqleak@bank',
  PAYMENT_PROVIDER: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_live_zqleak',
  RAZORPAY_KEY_SECRET: 'zqleak-rzp',
  RAZORPAY_WEBHOOK_SECRET: 'zqleak-hook',
  TELEGRAM_BOT_TOKEN: '1:zqleak-bot',
  TELEGRAM_CHAT_ID: 'zqleak-chat',
  SLACK_WEBHOOK_URL: 'https://slack.example.test/zqleak',
  DISCORD_WEBHOOK_URL: 'https://discord.example.test/zqleak',
  ANTHROPIC_API_KEY: 'zqleak-ai',
  VERCEL: '1',
  JOB_BOARDS: 'zqleak broken',
};

type Reply = { status: number; body?: unknown } | Error;
const good: Record<string, Reply> = {
  '/rest/v1/plans': { status: 200, body: [] },
  '/storage/v1/bucket/resumes': { status: 200, body: { public: false } },
  '/auth/v1/settings': { status: 200, body: { external: { google: true } } },
  'api.resend.com/domains': { status: 200, body: { data: [{ name: 'mail.example.test', status: 'verified' }] } },
  'api.razorpay.com': { status: 200, body: { items: [] } },
  'api.telegram.org': { status: 200, body: { ok: true } },
  '/rest/v1/jobs': { status: 200, body: [{ last_seen_at: new Date().toISOString() }] },
  'api.anthropic.com': { status: 200, body: { data: [] } },
};
/** Answers from a list, and remembers what was asked. Nothing leaves this computer. */
function web(replies: Record<string, Reply> = {}) {
  const asked: { url: string; method?: string; headers: Record<string, string> }[] = [];
  const all = { ...good, ...replies };
  const fetchFn = (async (url: string, init: RequestInit) => {
    asked.push({ url, method: init.method, headers: init.headers as Record<string, string> });
    const reply = all[Object.keys(all).find((k) => url.includes(k)) ?? ''] ?? { status: 200, body: {} };
    if (reply instanceof Error) throw reply;
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body ?? {}), { status: reply.status });
  }) as typeof fetch;
  return { fetchFn, asked };
}
const run = async (env: Env, replies?: Record<string, Reply>, switches = off) => {
  const all = await checkConnections(env, switches, web(replies).fetchFn);
  return (id: string) => all.find((s) => s.id === id) as Service;
};

test('everything answers: working only where a check proved it', async () => {
  const get = await run(full);
  for (const id of ['vercel', 'supabase', 'resend', 'alert_email', 'razorpay', 'ai', 'cron']) assert.equal(get(id).state, 'working', id);
  for (const id of ['telegram', 'slack', 'discord', 'google']) assert.equal(get(id).state, 'set', id);
  for (const id of ['upi', 'mailbox']) assert.equal(get(id).state, 'unknown', id);
  assert.match(get('vercel').detail, /Version a64f6ab\./);
});

test('checks only read, and ask Resend once', async () => {
  const { fetchFn, asked } = web();
  await checkConnections(full, off, fetchFn);
  assert.ok(asked.every((a) => a.method === 'GET'));
  assert.ok(!asked.some((a) => /slack|discord/.test(a.url)));
  assert.equal(asked.filter((a) => a.url.includes('resend')).length, 1);
  assert.equal(asked.find((a) => a.url.includes('razorpay'))?.headers.Authorization, `Basic ${Buffer.from('rzp_live_zqleak:zqleak-rzp').toString('base64')}`);
});

test('no key ever comes out, whatever the services answer', async () => {
  const echo = { message: 'zqleak', error: { description: 'zqleak' }, description: 'zqleak', data: [{ name: 'zqleak', status: 'zqleak' }] };
  const outcomes: Reply[] = [200, 400, 401, 403, 404, 429, 500].map((status) => ({ status, body: echo }));
  for (const reply of [...outcomes, new Error('fetch https://api.telegram.org/bot1:zqleak-bot failed')]) {
    const every = Object.fromEntries(Object.keys(good).map((k) => [k, reply]));
    const { fetchFn } = web({ ...every, 'example.test': reply, 'api.resend.com': reply });
    const out = JSON.stringify([await checkConnections(full, off, fetchFn), await sendTestAlert(full, fetchFn), fromSettings(full, off)]);
    assert.ok(!out.includes('zqleak'), out.match(/.{40}zqleak.{40}/)?.[0]);
    assert.ok(!out.includes(Buffer.from('rzp_live_zqleak').toString('base64').slice(0, 12)));
  }
});

test('a Resend key that may only send is alive but not proven', async () => {
  const get = await run(full, { 'api.resend.com/domains': { status: 401, body: { name: 'restricted_api_key' } } });
  assert.equal(get('resend').state, 'set');
  assert.match(get('resend').detail, /may only send/);
});

test('Resend: refused keys and domains that are not ready', async () => {
  const state = async (reply: Reply) => (await run(full, { 'api.resend.com/domains': reply }))('resend').state;
  assert.equal(await state({ status: 400, body: { name: 'validation_error' } }), 'problem');
  assert.equal(await state({ status: 200, body: { data: [] } }), 'problem');
  assert.equal(await state({ status: 200, body: { data: [{ name: 'mail.example.test', status: 'pending' }] } }), 'problem');
  assert.equal(await state({ status: 200, body: { data: [], has_more: true } }), 'set');
  assert.equal(await state({ status: 503 }), 'unknown');
});

test('Supabase trouble stops sales, and an open resume folder is a problem', async () => {
  const at = async (replies: Record<string, Reply>) => (await run(full, replies))('supabase');
  for (const reply of [{ status: 401 }, { status: 404 }, { status: 500 }, new Error('down')]) {
    const s = await at({ '/rest/v1/plans': reply });
    assert.deepEqual([s.state, s.stops], ['problem', true]);
  }
  assert.match((await at({ '/storage/v1/bucket/resumes': { status: 200, body: { public: true } } })).detail, /not private/);
  assert.match((await at({ '/storage/v1/bucket/resumes': { status: 400 } })).detail, /missing/);
});

test('Google follows both the switch and Supabase', async () => {
  const state = async (google: boolean, googleSignIn: boolean) =>
    (await run(full, { '/auth/v1/settings': { status: 200, body: { external: { google } } } }, { googleSignIn }))('google').state;
  assert.equal(await state(true, true), 'working');
  assert.equal(await state(true, false), 'set');
  assert.equal(await state(false, true), 'problem');
  assert.equal(await state(false, false), 'missing');
});

test('only a missing way to pay stops sales, not the unused one', () => {
  const stops = (env: Env) => fromSettings({ ...full, ...env }, off).filter((s) => s.stops).map((s) => s.id);
  assert.deepEqual(stops({}), []);
  assert.deepEqual(stops({ RAZORPAY_KEY_ID: '' }), []);
  assert.deepEqual(stops({ RAZORPAY_KEY_ID: '', UPI_ID: '' }), ['razorpay']);
  assert.deepEqual(stops({ PAYMENT_PROVIDER: 'upi_verified', UPI_ID: '' }), ['upi']);
  assert.deepEqual(stops({ PAYMENT_PROVIDER: '', UPI_ID: 'not an id' }), ['upi']);
  assert.equal(payingBy({ ...full, RAZORPAY_KEY_ID: 'rzp_test_1' }), 'upi');
  // Without any Razorpay key it is not listed at all, and UPI carries the warning
  const none = { RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '' };
  assert.ok(!fromSettings({ ...full, ...none }, off).some((s) => s.id === 'razorpay'));
  assert.deepEqual(stops(none), []);
  assert.deepEqual(stops({ ...none, UPI_ID: '' }), ['upi']);
  // A payment page whose payments cannot be confirmed closes checkout, even with a UPI ID
  const link = { PAYMENT_PROVIDER: 'hosted_link', NEXT_PUBLIC_CHECKOUT_URL_REMAKE: 'https://pay.example.test/rewrite' };
  assert.deepEqual(stops(link), ['upi']);
  assert.deepEqual(stops({ ...link, PAYMENT_WEBHOOK_SECRET: 'zqleak-other' }), []);
});

test('refused Razorpay keys stop sales only while customers pay that way', async () => {
  const bad = { 'api.razorpay.com': { status: 401 } };
  assert.equal((await run(full, bad))('razorpay').stops, true);
  assert.equal((await run({ ...full, PAYMENT_PROVIDER: 'upi_verified' }, bad))('razorpay').stops, false);
  assert.equal((await run(full, { 'api.razorpay.com': { status: 502 } }))('razorpay').stops, false);
});

test('empty settings: names what to add, and nothing for later is a problem', async () => {
  const { fetchFn, asked } = web();
  const all = await checkConnections({}, off, fetchFn);
  assert.equal(asked.length, 0);
  assert.deepEqual(all.filter((s) => s.stops).map((s) => s.id), ['supabase', 'upi']);
  assert.deepEqual(all.find((s) => s.id === 'telegram')?.missing, ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']);
  assert.ok(all.filter((s) => s.group === 'later').every((s) => s.state !== 'problem' && !s.stops));
});

test('a service that never answers does not hold up the page', async () => {
  const hang = ((_: string, init: RequestInit) =>
    new Promise((_ok, no) => {
      // Keeps the test alive while the time limit runs
      const wait = setTimeout(() => no(new Error('the time limit did not work')), 5000);
      init.signal!.addEventListener('abort', () => (clearTimeout(wait), no(init.signal!.reason)));
    })) as typeof fetch;
  const started = Date.now();
  const all = await checkConnections(full, off, hang, 50);
  assert.ok(Date.now() - started < 2000);
  assert.equal(all.find((s) => s.id === 'ai')?.state, 'unknown');
});

test('a key with a line break inside is refused without being sent', async () => {
  const { fetchFn, asked } = web();
  const all = await checkConnections({ ...full, ANTHROPIC_API_KEY: 'a\nb' }, off, fetchFn);
  assert.equal(all.find((s) => s.id === 'ai')?.state, 'problem');
  assert.ok(!asked.some((a) => a.url.includes('anthropic')));
});

test('problems come first', async () => {
  const all = await checkConnections({ ...full, UPI_ID: '' }, off, web({ 'api.razorpay.com': { status: 401 } }).fetchFn);
  const sell = problemsFirst(all).filter((s) => s.group === 'sell');
  assert.equal(sell[0].id, 'razorpay');
  assert.equal(sell.at(-1)?.state, 'working');
});

test('a test alert reports each channel by itself', async () => {
  const { fetchFn } = web({ 'api.resend.com/emails': { status: 200 }, 'api.telegram.org': { status: 400, body: { ok: false } }, 'discord.example.test': { status: 204 }, 'slack.example.test': new Error('x') });
  const got = Object.fromEntries((await sendTestAlert(full, fetchFn)).map((r) => [r.id, r.accepted]));
  assert.deepEqual(got, { alert_email: true, telegram: false, slack: false, discord: true });
  assert.deepEqual(await sendTestAlert({}, fetchFn), []);
});

test('a refused Telegram alert says what to do and shows the right chat number', async () => {
  const say = async (updates: Reply, env: Env = {}) => {
    const { fetchFn } = web({
      '/sendMessage': { status: 400, body: { ok: false } },
      '/getMe': { status: 200, body: { ok: true, result: { username: 'flow_test_bot' } } },
      '/getUpdates': updates,
    });
    // The list matches the first key it finds, so the general Telegram answer must not win
    const only = (async (url: string, init: RequestInit) => fetchFn(url.replace('api.telegram.org', 'tg.test'), init)) as typeof fetch;
    return (await sendTestAlert({ TELEGRAM_BOT_TOKEN: '1:zqleak-bot', TELEGRAM_CHAT_ID: '999', ...env }, only))[0].text;
  };
  const chat = (id: number, first_name: string, type = 'private') => ({ message: { chat: { id, first_name, type }, text: 'zqleak' } });
  const wrote: Reply = { status: 200, body: { ok: true, result: [chat(42, 'Asha <b>'), chat(-7, 'Group', 'group')] } };
  const wrong = await say(wrote);
  assert.match(wrong, /@flow_test_bot in the last day: 42 \(Asha b\)\. /);
  assert.ok(!/zqleak|999|Group/.test(wrong));
  assert.match(await say(wrote, { TELEGRAM_CHAT_ID: '42' }), /number is right/);
  assert.match(await say({ status: 200, body: { ok: true, result: [] } }), /press Start/);
  assert.match(await say({ status: 409, body: { ok: false } }), /new bot only for Flowmanic/);
});

test('automatic runs: working only after a recent run', async () => {
  const state = async (body: unknown, env: Env = {}) => (await run({ ...full, ...env }, { '/rest/v1/jobs': { status: 200, body } }))('cron').state;
  assert.equal(await state([]), 'set');
  assert.equal(await state([{ last_seen_at: new Date(0).toISOString() }]), 'set');
  assert.equal(await state([{ last_seen_at: new Date(Date.now() - 20 * 3_600_000).toISOString() }]), 'problem');
  assert.equal(await state([], { VERCEL: '' }), 'unknown');
});
