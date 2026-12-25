import { createAdminSupabase } from '@/lib/supabase/server';
import { remindOwner } from '@/lib/admin/reminders';
import { alertTeam } from '@/lib/alerts';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Runs every hour. vercel.json makes this address private there, so only Vercel's own scheduler can call it. */
export async function POST() {
  if (!process.env.VERCEL) return jsonError(404, 'Not found.');
  const admin = createAdminSupabase();
  if (!admin) return jsonError(503, 'The database is not connected.');
  try {
    return Response.json({ reminded: await remindOwner(admin, alertTeam) });
  } catch (e) {
    logError('remind', 'failed', e);
    return jsonError(500, 'The reminder run failed.');
  }
}
