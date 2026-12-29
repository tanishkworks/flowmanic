import { runSendTick } from '@/lib/apply/sender';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Called about every 10 minutes. Outside working hours it does nothing.
 * vercel.json makes this address private there, so only Vercel's own scheduler can call it.
 */
export async function POST() {
  if (!process.env.VERCEL) return jsonError(404, 'Not found.');
  try {
    return Response.json(await runSendTick(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    logError('send', 'tick failed', e);
    return jsonError(500, 'The sending run failed.');
  }
}
