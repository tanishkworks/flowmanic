import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Resend } from 'resend';
import { repliesOpen, replyAddress, replyTokens } from '../src/lib/replies/address';
import { classify } from '../src/lib/replies/classify';
import { handleReceived, type InboundDeps } from '../src/lib/replies/inbound';
import { htmlToText } from '../src/lib/replies/text';
import { verifyResendWebhook } from '../src/lib/replies/verify';
import { fakeSupabase } from './fake-supabase';

process.env.INBOUND_REPLY_DOMAIN = 'reply.flowmanic.test';
process.env.RESEND_FROM = 'Flowmanic <hello@flowmanic.test>';

const TOKEN = 'a'.repeat(32);
const ADDRESS = `r-${TOKEN}@reply.flowmanic.test`;

function setup(mail: Record<string, unknown> = {}, attachments: Record<string, unknown>[] = []) {
  const user = randomUUID();
  const fake = fakeSupabase(
    {
      job_matches: [{ id: randomUUID(), user_id: user, to_email: 'jobs@acme.test', reply_token: TOKEN, claimed_at: '2026-01-01T05:00:00Z', jobs: { title: 'Developer', company: 'Acme' } }],
      profiles: [{ id: user, email: 'asha@mail.test' }],
      gmail_connections: [{ user_id: user, gmail_address: 'asha.gmail@mail.test' }],
      replies: [],
      do_not_email: [],
    },
    { replies: 'provider_id', do_not_email: 'email' },
  );
  const sent: { payload: any; key?: string }[] = [];
  const outcomes: string[] = [];
  const errors: string[] = [];
  const resend = {
    emails: {
      receiving: {
        get: async (id: string) => ({
          data: {
            id, from: 'priya@acme.test', to: [ADDRESS], cc: [], reply_to: [], subject: 'Re: Developer', text: 'Can you come for an interview on Monday?',
            html: null, headers: { From: 'Priya S <priya@acme.test>' }, authentication: { dmarc: 'pass' }, ...mail,
          },
          error: null,
        }),
        attachments: { list: async () => ({ data: { data: attachments }, error: null }) },
      },
      send: async (payload: any, opts: any) => {
        const name = errors.shift();
        if (name) return { data: null, error: { name, message: name } };
        sent.push({ payload, key: opts?.idempotencyKey });
        return { data: { id: '1' }, error: null };
      },
    },
  } as unknown as InboundDeps['resend'];
  const deps: InboundDeps = {
    db: fake.db,
    resend,
    recordOutcome: async (_id, o) => void outcomes.push(o),
    fetchFn: (async () => new Response('file')) as typeof fetch,
  };
  const run = (data: Record<string, unknown> = {}) => handleReceived({ type: 'email.received', data: { email_id: 'email-0001', to: [ADDRESS], ...data } }, deps);
  return { ...fake, sent, outcomes, errors, run, resend };
}

test('reply addresses go both ways and need a domain', () => {
  assert.equal(replyAddress(TOKEN), ADDRESS);
  assert.deepEqual(replyTokens([`Asha <${ADDRESS.toUpperCase()}>`, `r-${TOKEN}@evil.test`, `r-${TOKEN}@reply.flowmanic.test.evil.test`, `xr-${TOKEN}@reply.flowmanic.test`]), [TOKEN]);
  assert.equal(replyAddress('bad token'), null);
  process.env.INBOUND_REPLY_DOMAIN = '';
  assert.equal(replyAddress(TOKEN), null);
  assert.deepEqual(replyTokens([ADDRESS]), []);
  process.env.INBOUND_REPLY_DOMAIN = 'reply.flowmanic.test';
});

test('the reply address is used only when replies can be read', () => {
  const { RESEND_API_KEY, RESEND_WEBHOOK_SECRET } = process.env;
  process.env.RESEND_API_KEY = 're_test';
  process.env.RESEND_WEBHOOK_SECRET = '';
  assert.equal(repliesOpen(), false);
  process.env.RESEND_WEBHOOK_SECRET = 'whsec_test';
  assert.equal(repliesOpen(), true);
  process.env.RESEND_API_KEY = '';
  assert.equal(repliesOpen(), false);
  Object.assign(process.env, { RESEND_API_KEY: RESEND_API_KEY ?? '', RESEND_WEBHOOK_SECRET: RESEND_WEBHOOK_SECRET ?? '' });
});

test('webhook signatures: good, forged, changed and old', () => {
  const resend = new Resend('re_test');
  const key = crypto.randomBytes(24);
  const secret = `whsec_${key.toString('base64')}`;
  const body = '{"type":"email.received"}';
  const signed = (secondsAgo = 0, k = key) => {
    const ts = String(Math.floor(Date.now() / 1000) - secondsAgo);
    const sig = crypto.createHmac('sha256', k).update(`msg_1.${ts}.${body}`).digest('base64');
    return new Headers({ 'svix-id': 'msg_1', 'svix-timestamp': ts, 'svix-signature': `v1,${sig}` });
  };
  assert.deepEqual(verifyResendWebhook(resend, body, signed(), secret), { type: 'email.received' });
  assert.equal(verifyResendWebhook(resend, `${body} `, signed(), secret), null);
  assert.equal(verifyResendWebhook(resend, body, signed(0, crypto.randomBytes(24)), secret), null);
  assert.equal(verifyResendWebhook(resend, body, signed(3600), secret), null);
  assert.equal(verifyResendWebhook(resend, body, signed(-3600), secret), null);
  assert.equal(verifyResendWebhook(resend, body, new Headers(), secret), null);
  assert.equal(verifyResendWebhook(resend, body, signed(), ''), null);
});

test('emails are sorted into reply, auto, bounce and opt-out', () => {
  const kind = (text: string, subject = 'Re: Developer', headers: Record<string, string> = {}, from = 'hr@acme.test') => classify({ from, subject, text, headers });
  const quoted = '\n\nOn Mon, 1 Dec 2026, Asha <a@t.test> wrote:\n> Reply stop and please do not contact me again';

  assert.equal(kind('We would like to invite you for an interview.'), 'reply');
  assert.equal(kind(`Sounds good.${quoted}`), 'reply');
  assert.equal(kind('We have received your application. Are you free on Friday?'), 'reply');
  assert.equal(kind('Interview on Monday 10 am', 'Invitation: Interview', { 'auto-submitted': 'auto-generated' }), 'reply');
  assert.equal(kind('Sorry, we went with someone else.\n\nIf you no longer want our emails, unsubscribe me links are below.'), 'reply');

  assert.equal(kind('We have received your application. If you are shortlisted we will contact you for an interview.'), 'auto');
  assert.equal(kind('Please do not contact us for status updates. Thank you for applying.'), 'auto');
  assert.equal(kind('I am away until Monday. Call me to schedule.', 'Automatic reply: Developer'), 'auto');
  assert.equal(kind('Away', 'Re: x', { 'auto-submitted': 'auto-replied' }), 'auto');

  assert.equal(kind("Please don't email us again."), 'optout');
  assert.equal(kind('Unsubscribe'), 'optout');
  assert.equal(kind(`Kindly remove this address from your mailing list.${quoted}`), 'optout');
  assert.equal(kind('Stop emailing me!'), 'optout');

  assert.equal(kind('Address not found', 'Delivery Status Notification (Failure)', {}, 'mailer-daemon@googlemail.com'), 'bounce');
  assert.equal(kind('x', 'x', { 'content-type': 'multipart/report; report-type=delivery-status' }), 'bounce');
  assert.equal(kind('Still trying', 'Delivery Status Notification (Delay)', {}, 'mailer-daemon@googlemail.com'), 'auto');
});

test('HTML becomes text: scripts gone, links kept, hostile input is quick', () => {
  const html = '<style>p{}</style><p>Hello&nbsp;<b>Asha</b> &lt;b&gt;</p><script>alert(1)</script><a href="https://meet.test/a?b=1&amp;c=2">Join</a><a href="javascript:alert(1)">x</a><br>5 < 6';
  const text = htmlToText(html);
  assert.match(text, /Hello Asha <b>/);
  assert.match(text, /Join \(https:\/\/meet\.test\/a\?b=1&c=2\)/);
  assert.doesNotMatch(text, /alert|p\{\}/);
  assert.match(text, /5 < 6/);
  const start = Date.now();
  for (const bad of ['<!--', '<', '<a href="', '<script>', '&#', '<div><']) htmlToText(bad.repeat(200_000));
  assert.ok(Date.now() - start < 3000);
});

test('a reply is saved once, forwarded once, with the recruiter as Reply-To', async () => {
  const s = setup({}, [
    { filename: 'jd.pdf', size: 4, content_type: 'application/pdf', download_url: 'https://files.test/1' },
    { filename: 'big.zip', size: 50_000_000, content_type: 'application/zip', download_url: 'https://files.test/2' },
    { filename: 'run.exe', size: 4, content_type: 'application/x-msdownload', download_url: 'https://files.test/3' },
    { filename: 'logo.png', size: 4, content_type: 'image/png', content_disposition: 'inline', download_url: 'https://files.test/4' },
  ]);
  assert.deepEqual(await s.run(), { saved: 1, forwarded: 1 });
  await s.run();
  assert.equal(s.tables.replies.length, 1);
  assert.equal(s.sent.length, 1);
  const { payload } = s.sent[0];
  assert.deepEqual(payload.to, ['asha@mail.test']);
  assert.equal(payload.replyTo, 'priya@acme.test');
  assert.equal(payload.html, undefined);
  assert.deepEqual(payload.attachments.map((a: any) => a.filename), ['jd.pdf']);
  assert.match(payload.text, /big\.zip, run\.exe/);
  assert.deepEqual(s.tables.replies[0].attachment_names, ['jd.pdf', 'big.zip', 'run.exe']);
  assert.equal(s.tables.replies[0].from_name, 'Priya S');
  assert.ok(s.outcomes.every((o) => o === 'replied'));
});

test('a failed forward is retried without a second row', async () => {
  const s = setup();
  s.errors.push('internal_server_error');
  await assert.rejects(s.run());
  assert.equal(s.tables.replies.length, 1);
  assert.equal(s.tables.replies[0].forwarded_at, undefined);
  assert.equal((await s.run()).forwarded, 1);
  assert.equal(s.tables.replies.length, 1);
  assert.equal(s.sent.length, 1);

  // Sent, but saving the time failed: the same key goes out again, and Resend drops the repeat
  const t = setup();
  t.fail.next = 'replies.update';
  await assert.rejects(t.run());
  await t.run();
  assert.equal(new Set(t.sent.map((x) => x.key)).size, 1);
});

test('a refused attachment does not hold back the message', async () => {
  const s = setup({}, [{ filename: 'jd.pdf', size: 4, content_type: 'application/pdf', download_url: 'https://files.test/1' }]);
  s.errors.push('invalid_attachment');
  await s.run();
  assert.equal(s.sent[0].payload.attachments, undefined);
  assert.match(s.sent[0].payload.text, /jd\.pdf/);
});

test('no loops, no strangers', async () => {
  for (const mail of [
    { from: 'hello@flowmanic.test' },
    { from: 'x@reply.flowmanic.test' },
    { from: 'asha@mail.test' },
    { from: 'asha.gmail@mail.test' },
    { headers: { 'X-Flowmanic-Forward': '1' } },
  ]) {
    const s = setup(mail);
    await s.run();
    assert.equal(s.tables.replies.length + s.sent.length + s.outcomes.length, 0, JSON.stringify(mail));
  }
  const s = setup();
  assert.equal((await s.run({ to: [`r-${'b'.repeat(32)}@reply.flowmanic.test`] })).ignored, 'unknown reply address');
  assert.equal((await s.run({ to: ['someone@reply.flowmanic.test'] })).ignored, 'no reply address');
  assert.equal((await s.run({ to: ['x@y.test'], cc: [ADDRESS] })).saved, 1);
});

test('automatic mail is saved, not forwarded. Bounces and opt-outs block the address', async () => {
  const auto = setup({ headers: { 'auto-submitted': 'auto-replied' } });
  await auto.run();
  assert.equal(auto.tables.replies[0].kind, 'auto');
  assert.equal(auto.sent.length + auto.outcomes.length, 0);

  const bounce = setup({ from: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Failure)', text: 'Address not found' });
  await bounce.run();
  assert.deepEqual(bounce.outcomes, ['bounced']);
  assert.deepEqual(bounce.tables.do_not_email.map((r) => r.email), ['jobs@acme.test']);
  assert.equal(bounce.sent.length, 0);

  const stop = setup({ text: 'Please stop emailing us.' });
  await stop.run();
  assert.deepEqual(stop.tables.do_not_email.map((r) => r.email).sort(), ['jobs@acme.test', 'priya@acme.test']);
  assert.notEqual(stop.sent[0].payload.replyTo, 'priya@acme.test');

  const forged = setup({ text: 'Please stop emailing us.', authentication: { dmarc: 'fail' } });
  await forged.run();
  assert.deepEqual(forged.tables.do_not_email.map((r) => r.email), ['jobs@acme.test']);
  assert.match(forged.sent[0].payload.text, /Be careful/);
});

test('sizes are bounded and control characters removed', async () => {
  const s = setup({ text: `\u0000${'x'.repeat(100_000)}`, subject: 'a\r\nBcc: evil@x.test' });
  await s.run();
  assert.ok(s.tables.replies[0].body_text.length <= 20_000);
  assert.ok(!s.tables.replies[0].body_text.includes('\u0000'));
  assert.doesNotMatch(s.sent[0].payload.subject, /[\r\n]/);
  assert.ok(s.sent[0].payload.text.includes('cut off'));
});

test('an answer to an email that was never sent changes nothing', async () => {
  const early = setup({ text: 'Please stop emailing us.' });
  early.tables.job_matches[0].claimed_at = null;
  await early.run();
  assert.deepEqual([early.tables.do_not_email.length, early.tables.replies.length, early.sent.length, early.outcomes.length], [0, 0, 0, 0]);
});
