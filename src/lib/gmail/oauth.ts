import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { brand } from '@/config/brand';
import { open, seal } from './crypto';

/** Can only send. Never add a scope that reads mail. */
export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const SCOPES = `openid email ${SEND_SCOPE}`;

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const TIMEOUT_MS = 8000;

export const OAUTH_COOKIE = 'fm_gmail_oauth';
export const OAUTH_COOKIE_SECONDS = 600;

export type Fetch = typeof fetch;

function siteUrl(): string {
  return brand.url.replace(/\/$/, '');
}

export function redirectUri(): string {
  return `${siteUrl()}/api/gmail/callback`;
}

export function dashboardUrl(result: 'connected' | 'denied' | 'error'): string {
  return `${siteUrl()}/dashboard?gmail=${result}`;
}

export function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: siteUrl().startsWith('https://'),
    sameSite: 'lax' as const,
    path: '/api/gmail',
    maxAge: OAUTH_COOKIE_SECONDS,
  };
}

/** The Google page to open and the sealed cookie that must come back with the answer. */
export function startOAuth(userId: string, loginHint?: string): { url: string; cookie: string } {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  if (loginHint) params.set('login_hint', loginHint);
  const expires = Date.now() + OAUTH_COOKIE_SECONDS * 1000;
  return { url: `${AUTH_URL}?${params}`, cookie: seal(JSON.stringify({ state, verifier, expires }), `oauth:${userId}`) };
}

/** The PKCE verifier when the cookie was made for this user, is fresh and matches the state. Otherwise null. */
export function checkOAuthState(cookie: string | undefined, state: string | null, userId: string): string | null {
  const text = cookie && state ? open(cookie, `oauth:${userId}`) : null;
  if (!text || !state) return null;
  const saved = JSON.parse(text) as { state: string; verifier: string; expires: number };
  const a = Buffer.from(saved.state);
  const b = Buffer.from(state);
  if (saved.expires < Date.now() || a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return saved.verifier;
}

async function tokenRequest(fields: Record<string, string>, doFetch: Fetch): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const res = await doFetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      ...fields,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: res.ok, status: res.status, body: body ?? {} };
}

export type ExchangeResult =
  | { ok: true; refreshToken: string; address: string; scope: string }
  | { ok: false; reason: 'no_send_permission' | 'failed'; detail: string };

/** Swaps the one-time code for a refresh token and checks what the customer really allowed. */
export async function exchangeCode(code: string, verifier: string, doFetch: Fetch = fetch): Promise<ExchangeResult> {
  const { ok, status, body } = await tokenRequest(
    { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri() },
    doFetch,
  );
  if (!ok) return { ok: false, reason: 'failed', detail: `token exchange ${status} ${String(body.error ?? '')}` };

  // People can untick the send permission on Google's page and still press Continue
  const scope = String(body.scope ?? '');
  if (!scope.split(' ').includes(SEND_SCOPE)) return { ok: false, reason: 'no_send_permission', detail: 'send permission was not ticked' };

  const address = addressFromIdToken(String(body.id_token ?? ''));
  if (!address) return { ok: false, reason: 'failed', detail: 'no verified address in the answer' };
  if (typeof body.refresh_token !== 'string' || !body.refresh_token) {
    return { ok: false, reason: 'failed', detail: 'no refresh token in the answer' };
  }
  return { ok: true, refreshToken: body.refresh_token, address, scope };
}

/** The token came straight from Google over TLS, so its signature needs no separate check. */
function addressFromIdToken(idToken: string): string | null {
  try {
    const c = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
    const issuerOk = c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com';
    if (!issuerOk || c.aud !== process.env.GOOGLE_CLIENT_ID || c.email_verified !== true || typeof c.email !== 'string') return null;
    return c.email.toLowerCase();
  } catch {
    return null;
  }
}

export type AccessResult =
  | { ok: true; accessToken: string }
  /** revoked: the customer must connect again. setup: our own Google settings are wrong. temporary: try later. */
  | { ok: false; reason: 'revoked' | 'setup' | 'temporary'; detail: string };

export async function refreshAccessToken(refreshToken: string, doFetch: Fetch = fetch): Promise<AccessResult> {
  try {
    const { ok, status, body } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken }, doFetch);
    if (ok && typeof body.access_token === 'string') return { ok: true, accessToken: body.access_token };
    const code = String(body.error ?? '');
    const detail = `token refresh ${status} ${code}`.trim();
    if (code === 'invalid_grant') return { ok: false, reason: 'revoked', detail };
    if (['invalid_client', 'unauthorized_client', 'deleted_client'].includes(code)) return { ok: false, reason: 'setup', detail };
    return { ok: false, reason: 'temporary', detail };
  } catch (e) {
    return { ok: false, reason: 'temporary', detail: `token refresh ${(e as Error).name}` };
  }
}

/** Tells Google to cancel the permission. Best effort: true when Google confirmed it. */
export async function revokeAtGoogle(refreshToken: string, doFetch: Fetch = fetch): Promise<boolean> {
  try {
    const res = await doFetch(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}
