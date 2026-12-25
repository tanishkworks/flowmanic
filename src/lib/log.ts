/**
 * One line of JSON per problem, so the hosting log can be searched by area, for example area:"payments".
 * Never pass an email, name, phone number, payment reference or file text. Order ids are fine.
 */
type Extra = Record<string, string | number | boolean | null | undefined>;

/** The message only. Mail services repeat the address in theirs, so addresses are taken out. */
export function reason(err: unknown): string | undefined {
  if (err == null) return undefined;
  const message = typeof err === 'string' ? err : (err as { message?: unknown }).message;
  return (typeof message === 'string' && message ? message : 'unknown error').replace(/[^\s<>"'(]+@[^\s<>"')]+/g, '[email]').slice(0, 500);
}

function write(level: 'warn' | 'error', area: string, message: string, err?: unknown, extra: Extra = {}) {
  console[level](JSON.stringify({ level, area, message, error: reason(err), ...extra, time: new Date().toISOString() }));
}

export const logError = (area: string, message: string, err?: unknown, extra?: Extra) => write('error', area, message, err, extra);
export const logWarn = (area: string, message: string, err?: unknown, extra?: Extra) => write('warn', area, message, err, extra);
