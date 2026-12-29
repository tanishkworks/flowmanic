import { applicationsOpen } from '@/config/brand';
import { runSendTick } from '@/lib/apply/sender';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Called about every 15 minutes. Outside working hours, and while the plans that include applying are closed, it does nothing.
 * vercel.json makes this address private there, so only Vercel's own scheduler can call it.
 */
export async function POST() {
  if (!process.env.VERCEL) return jsonError(404, 'Not found.');
  if (!applicationsOpen) return Response.json({ sent: 0, failed: 0, skipped: ['The plans that include applying are closed.'] });
  try {
    return Response.json(await runSendTick(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    logError('send', 'tick failed', e);
    return jsonError(500, 'The sending run failed.');
  }
}
