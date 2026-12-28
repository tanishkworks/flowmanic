import { alertTeam } from '@/lib/alerts';
import { weeklyNumbers } from '@/lib/counts';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Runs on Monday mornings. vercel.json makes this address private there, so only Vercel's own scheduler can call it. */
export async function POST() {
  if (!process.env.VERCEL) return jsonError(404, 'Not found.');
  const admin = createAdminSupabase();
  if (!admin) return jsonError(503, 'The database is not connected.');
  try {
    const { subject, lines } = await weeklyNumbers(admin);
    return Response.json({ sent: await alertTeam(subject, lines) });
  } catch (e) {
    logError('weekly', 'failed', e);
    return jsonError(500, 'The weekly numbers failed.');
  }
}
