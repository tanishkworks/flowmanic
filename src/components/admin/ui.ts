/** Small shared helpers for the owner dashboard. Safe in the browser and on the server. */
const IST = 'Asia/Kolkata';
const HOUR = 3_600_000;

export const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST });
export const dayTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: IST });

/** "5 min ago", "3 h ago", "2 days ago", then the date. */
export function ago(iso: string, now = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / 60_000)} min ago`;
  if (ms < 24 * HOUR) return `${Math.floor(ms / HOUR)} h ago`;
  const days = Math.floor(ms / (24 * HOUR));
  return days < 7 ? `${days} ${days === 1 ? 'day' : 'days'} ago` : day(iso);
}

/** A rewrite is promised within 48 hours of the payment and the resume. Negative hours mean late. */
export function hoursLeft(from: string, promisedHours: number, now = Date.now()): number {
  return Math.floor((new Date(from).getTime() + promisedHours * HOUR - now) / HOUR);
}
/** Hours up to two days late, then days. */
export const dueText = (h: number) => (h <= -48 ? `${Math.floor(-h / 24)} days late` : h < 0 ? `${-h} h late` : h < 1 ? 'due within the hour' : `${h} h left`);

export const shortId = (id: string) => id.slice(0, 8);

/** One spreadsheet cell. A leading = + - @ would run as a formula, so it gets a quote in front. */
export function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  const safe = typeof v !== 'number' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
