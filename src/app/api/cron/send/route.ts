import { cronAuthError } from '@/lib/apply/cron-auth';
import { runSendTick } from '@/lib/apply/sender';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Called about every 10 minutes. Outside working hours it does nothing. */
export async function GET(req: Request) {
  const refused = cronAuthError(req);
  if (refused) return refused;
  try {
    return Response.json(await runSendTick(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    logError('send', 'tick failed', e);
    return jsonError(500, 'The sending run failed.');
  }
}
