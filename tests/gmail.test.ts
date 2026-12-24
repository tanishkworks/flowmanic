import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { cronAuthError } from '../src/lib/apply/cron-auth';
import { isGmailConfigured } from '../src/lib/gmail/connection';
import { open, seal } from '../src/lib/gmail/crypto';
import { buildMessage, headerText, isPlainAddress, resumeFilename, resumeType } from '../src/lib/gmail/mime';
import { SEND_SCOPE, checkOAuthState, exchangeCode, refreshAccessToken, revokeAtGoogle, startOAuth } from '../src/lib/gmail/oauth';
import { sendMessage } from '../src/lib/gmail/send';

process.env.GMAIL_TOKEN_KEY = randomBytes(32).toString('base64');
process.env.GOOGLE_CLIENT_ID = 'client';
process.env.GOOGLE_CLIENT_SECRET = 'secret';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fakeFetch = (make: () => Response | Promise<Response>, seen: { url: string; init: RequestInit }[] = []) =>
  (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), init });
    return make();
  }) as unknown as typeof fetch;

test('sealed values open only for the same user, key and content', () => {
  const s = seal('refresh-token', 'user-a');
  assert.ok(!s.includes('refresh-token'));
  assert.notEqual(s, seal('refresh-token', 'user-a'));
  assert.equal(open(s, 'user-a'), 'refresh-token');
  assert.equal(open(s, 'user-b'), null);
  assert.equal(open(s.slice(0, -3) + (s.endsWith('AAA') ? 'BBB' : 'AAA'), 'user-a'), null);
  assert.equal(open('', 'user-a'), null);
  assert.equal(open('v1.abc', 'user-a'), null);
});

test('a missing or short key closes the feature', () => {
  const key = process.env.GMAIL_TOKEN_KEY;
  assert.equal(isGmailConfigured(), true);
  process.env.GMAIL_TOKEN_KEY = 'c2hvcnQ=';
  assert.equal(isGmailConfigured(), false);
  assert.throws(() => seal('x', 'y'));
  process.env.GMAIL_TOKEN_KEY = key;
});

test('sign-in address asks only for sending and binds the answer to one user', () => {
  const { url, cookie } = startOAuth('user-a', 'me@example.com');
  const q = new URL(url).searchParams;
  assert.equal(q.get('scope'), `openid email ${SEND_SCOPE}`);
  assert.equal(q.get('access_type'), 'offline');
  assert.equal(q.get('prompt'), 'consent');
  assert.equal(q.get('code_challenge_method'), 'S256');
  const state = q.get('state')!;
  const verifier = checkOAuthState(cookie, state, 'user-a')!;
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), q.get('code_challenge'));
  assert.ok(!cookie.includes(state));
  assert.equal(checkOAuthState(cookie, state, 'user-b'), null);
  assert.equal(checkOAuthState(cookie, `${state}x`, 'user-a'), null);
  assert.equal(checkOAuthState(cookie, null, 'user-a'), null);
  assert.equal(checkOAuthState(undefined, state, 'user-a'), null);
  const old = seal(JSON.stringify({ state, verifier, expires: Date.now() - 1 }), 'oauth:user-a');
  assert.equal(checkOAuthState(old, state, 'user-a'), null);
});

test('code exchange checks the permission really given and the address', async () => {
  const idToken = (claims: object) =>
    `h.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client', email: 'Me@Example.com', email_verified: true, ...claims })).toString('base64url')}.s`;
  const good = { refresh_token: 'r', scope: `openid ${SEND_SCOPE}`, id_token: idToken({}) };
  const seen: { url: string; init: RequestInit }[] = [];
  const res = await exchangeCode('code', 'ver', fakeFetch(() => json(200, good), seen));
  assert.deepEqual(res, { ok: true, refreshToken: 'r', address: 'me@example.com', scope: good.scope });
  const sent = new URLSearchParams(String(seen[0].init.body));
  assert.equal(sent.get('code_verifier'), 'ver');

  const reason = async (body: object, status = 200) => {
    const r = await exchangeCode('c', 'v', fakeFetch(() => json(status, body)));
    return r.ok ? 'ok' : r.reason;
  };
  assert.equal(await reason({ ...good, scope: 'openid https://www.googleapis.com/auth/userinfo.email' }), 'no_send_permission');
  assert.equal(await reason({ ...good, scope: `${SEND_SCOPE}.other` }), 'no_send_permission');
  assert.equal(await reason({ ...good, refresh_token: undefined }), 'failed');
  assert.equal(await reason({ ...good, id_token: idToken({ aud: 'someone-else' }) }), 'failed');
  assert.equal(await reason({ ...good, id_token: idToken({ email_verified: false }) }), 'failed');
  assert.equal(await reason({ error: 'invalid_grant' }, 400), 'failed');
});

test('token refresh tells an ended permission from our own mistakes and short problems', async () => {
  const reason = async (status: number, body: object) => {
    const r = await refreshAccessToken('r', fakeFetch(() => json(status, body)));
    return r.ok ? r.accessToken : r.reason;
  };
  assert.equal(await reason(200, { access_token: 'a' }), 'a');
  assert.equal(await reason(400, { error: 'invalid_grant' }), 'revoked');
  assert.equal(await reason(401, { error: 'invalid_client' }), 'setup');
  assert.equal(await reason(503, {}), 'temporary');
  const down = await refreshAccessToken('r', fakeFetch(() => Promise.reject(new TypeError('fetch failed'))));
  assert.equal(down.ok ? '' : down.reason, 'temporary');
  assert.equal(await revokeAtGoogle('r', fakeFetch(() => json(200, {}))), true);
  assert.equal(await revokeAtGoogle('r', fakeFetch(() => Promise.reject(new Error('x')))), false);
});

const email = {
  fromAddress: 'asha@gmail.com',
  fromName: 'Asha Rao',
  to: 'jobs@acme.example',
  replyTo: 'r-abcdefabcdefabcdef@in.example.com',
  subject: 'Application for Analyst',
  body: 'Hello,\nनमस्ते\n',
  attachment: { filename: 'Asha-Rao-Resume.pdf', contentType: 'application/pdf', bytes: randomBytes(5000) },
};

function decodeHeader(raw: string): string {
  const unfolded = raw.replace(/\r\n (?==\?)/g, '').replace(/\r\n /g, ' ');
  return unfolded.replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
}

test('message is well formed and carries the resume unchanged', () => {
  const raw = buildMessage(email);
  assert.ok(!/[^\r]\n/.test(raw), 'every line ends with CRLF');
  assert.ok(raw.split('\r\n').every((l) => l.length <= 100));
  assert.match(raw, /^From: "Asha Rao" <asha@gmail.com>\r\nTo: jobs@acme.example\r\nReply-To: r-abcdefabcdefabcdef@in.example.com\r\n/);
  assert.match(raw, /filename="Asha-Rao-Resume.pdf"/);
  const boundary = /boundary="([^"]+)"/.exec(raw)![1];
  const parts = raw.split(`--${boundary}`);
  assert.equal(parts.length, 4);
  const content = (p: string) => Buffer.from(p.split('\r\n\r\n')[1], 'base64');
  assert.equal(content(parts[1]).toString('utf8'), 'Hello,\r\nनमस्ते\r\n');
  assert.deepEqual(content(parts[2]), Buffer.from(email.attachment.bytes));
  assert.ok(!buildMessage({ ...email, replyTo: null }).includes('Reply-To'));
});

test('headers keep every language and cannot be injected', () => {
  const subject = 'आवेदन: डेटा विश्लेषक 🙂 '.repeat(6).trim();
  const encoded = headerText(subject);
  assert.equal(decodeHeader(encoded), subject);
  assert.ok(encoded.split('\r\n').every((l) => l.trim().length <= 75));
  assert.equal(headerText('Hi\r\nBcc: x@y.example'), 'Hi Bcc: x@y.example');
  assert.ok(headerText('=?UTF-8?B?QQ==?=').startsWith('=?UTF-8?B?PT9'));

  const raw = buildMessage({ ...email, subject: 'A\r\nBcc: x@y.example\r\n\r\nbody', fromName: 'Eve"\r\nBcc: z@y.example <e@e.example>' });
  const head = raw.split('\r\n\r\n')[0].split('\r\n');
  assert.ok(!head.some((l) => /^bcc:/i.test(l)));
  assert.equal(head.filter((l) => l.startsWith('From:')).length, 1);
  assert.throws(() => buildMessage({ ...email, to: 'a@b.example\r\nBcc: c@d.example' }));
  assert.throws(() => buildMessage({ ...email, to: 'a@b.example, c@d.example' }));
  assert.throws(() => buildMessage({ ...email, replyTo: 'x' }));
});

test('addresses, file names and file types', () => {
  for (const ok of ['hr@acme.co.in', "o'neil+jobs@a-b.example"]) assert.equal(isPlainAddress(ok), true, ok);
  for (const bad of ['', 'a@b', 'a b@c.example', '<a@b.example>', '.a@b.example', 'a@-b.example', 'a@b.example\n']) assert.equal(isPlainAddress(bad), false, bad);
  assert.equal(resumeFilename('Asha  Devi Rao', 'pdf'), 'Asha-Rao-Resume.pdf');
  assert.equal(resumeFilename('José "../x"', 'docx'), 'Jose-x-Resume.docx');
  assert.equal(resumeFilename('आशा', 'pdf'), 'Resume.pdf');
  assert.equal(resumeType(Buffer.from('%PDF-1.7 ...'))?.extension, 'pdf');
  assert.equal(resumeType(Buffer.from('PK\u0003\u0004...'))?.extension, 'docx');
  assert.equal(resumeType(Buffer.from('<html>')), null);
});

test('send results: only clear refusals may be tried again', async () => {
  const kind = async (status: number, body: unknown) => {
    const r = await sendMessage('t', 'm', fakeFetch(() => json(status, body)));
    return r.kind === 'not_sent' ? `${r.kind}:${r.fault}` : r.kind;
  };
  const reason = (r: string) => ({ error: { errors: [{ reason: r }] } });
  assert.equal(await kind(200, { id: '1' }), 'sent');
  assert.equal(await kind(200, 'odd'), 'sent');
  assert.equal(await kind(429, {}), 'not_sent:limit');
  assert.equal(await kind(503, {}), 'not_sent:limit');
  assert.equal(await kind(401, {}), 'not_sent:limit');
  assert.equal(await kind(403, reason('userRateLimitExceeded')), 'not_sent:limit');
  assert.equal(await kind(403, reason('insufficientPermissions')), 'not_sent:account');
  assert.equal(await kind(400, reason('failedPrecondition')), 'not_sent:account');
  assert.equal(await kind(403, reason('accessNotConfigured')), 'not_sent:setup');
  assert.equal(await kind(400, reason('invalidArgument')), 'bad_message');
  for (const s of [500, 502, 504]) assert.equal(await kind(s, {}), 'unknown');
  const thrown = async (e: Error) => (await sendMessage('t', 'm', fakeFetch(() => Promise.reject(e)))).kind;
  assert.equal(await thrown(new DOMException('late', 'TimeoutError')), 'unknown');
  assert.equal(await thrown(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })), 'unknown');
  assert.equal(await thrown(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })), 'not_sent');
});

test('scheduled routes need the exact secret', () => {
  const req = (auth?: string) => new Request('http://x/api/cron/send', auth ? { headers: { authorization: auth } } : {});
  delete process.env.CRON_SECRET;
  assert.equal(cronAuthError(req('Bearer '))?.status, 503);
  process.env.CRON_SECRET = 's3cret';
  assert.equal(cronAuthError(req())?.status, 401);
  assert.equal(cronAuthError(req('Bearer s3cre'))?.status, 401);
  assert.equal(cronAuthError(req('Bearer s3cret')), null);
});
