import { createHash, timingSafeEqual } from 'node:crypto';
import { jsonError } from '@/lib/http';

/** Guards the scheduled routes. Returns the refusal to send back, or null when the caller may go on. */
export function cronAuthError(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return jsonError(503, 'Scheduled jobs are not set up yet.');
  const digest = (s: string) => createHash('sha256').update(s).digest();
  const given = req.headers.get('authorization') || '';
  // Hashing first gives equal lengths, so the comparison takes the same time for any input
  return timingSafeEqual(digest(given), digest(`Bearer ${secret}`)) ? null : jsonError(401, 'Not allowed.');
}
