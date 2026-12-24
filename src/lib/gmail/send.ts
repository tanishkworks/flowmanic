import type { Fetch } from './oauth';

const SEND_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media';
export const SEND_TIMEOUT_MS = 15_000;

/**
 * sent: Gmail accepted it.
 * not_sent: Gmail clearly refused or was never reached, so it is safe to try later. `fault` says who has to act:
 *   nobody (limit), the customer (account), or us (setup).
 * bad_message: this one email was refused for good.
 * unknown: it may or may not have left. Never send it again.
 */
export type SendResult =
  | { kind: 'sent'; id: string | null }
  | { kind: 'not_sent'; fault: 'limit' | 'account' | 'setup'; detail: string }
  | { kind: 'bad_message'; detail: string }
  | { kind: 'unknown'; detail: string };

/** The connection was never made, so nothing can have been sent. */
const NEVER_REACHED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT']);

const LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded']);
const ACCOUNT_REASONS = new Set(['insufficientPermissions', 'failedPrecondition', 'domainPolicy', 'delegationDenied']);

export async function sendMessage(accessToken: string, message: string, doFetch: Fetch = fetch): Promise<SendResult> {
  let res: Response;
  try {
    res = await doFetch(SEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'message/rfc822' },
      body: message,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    const code = err.cause?.code ?? '';
    if (NEVER_REACHED.has(code)) return { kind: 'not_sent', fault: 'limit', detail: `Gmail could not be reached (${code})` };
    return { kind: 'unknown', detail: `no answer from Gmail (${code || err.name})` };
  }

  const body = (await res.json().catch(() => null)) as {
    id?: string;
    error?: { errors?: { reason?: string }[]; status?: string };
  } | null;
  if (res.ok) return { kind: 'sent', id: typeof body?.id === 'string' ? body.id : null };

  const reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? '';
  const detail = `Gmail answered ${res.status} ${reason}`.trim();
  if (res.status === 429 || res.status === 503) return { kind: 'not_sent', fault: 'limit', detail };
  if (res.status === 401) return { kind: 'not_sent', fault: 'limit', detail };
  if (res.status === 403 || res.status === 400) {
    if (LIMIT_REASONS.has(reason)) return { kind: 'not_sent', fault: 'limit', detail };
    if (ACCOUNT_REASONS.has(reason)) return { kind: 'not_sent', fault: 'account', detail };
    return res.status === 403 ? { kind: 'not_sent', fault: 'setup', detail } : { kind: 'bad_message', detail };
  }
  if (res.status < 500 && res.status >= 400) return { kind: 'bad_message', detail };
  // 500, 502 and 504 can come after Gmail already took the email
  return { kind: 'unknown', detail };
}
