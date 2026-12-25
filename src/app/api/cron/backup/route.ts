import { makeBackup } from '@/lib/admin/backup';
import { alertTeam } from '@/lib/alerts';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Runs every night. vercel.json makes this address private there, so only Vercel's own scheduler can call it. */
export async function POST() {
  if (!process.env.VERCEL) return jsonError(404, 'Not found.');
  const admin = createAdminSupabase();
  if (!admin) return jsonError(503, 'The database is not connected.');
  try {
    return Response.json(await makeBackup(admin));
  } catch (e) {
    logError('backup', 'failed', e);
    await alertTeam('The nightly backup failed', ['Customer data was not backed up last night. Yesterday’s backup is still there.', 'Ask Claude to look at the backup in the site’s log.']);
    return jsonError(500, 'The backup failed.');
  }
}
