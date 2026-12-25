import { NextResponse } from 'next/server';
import { disconnectGmail } from '@/lib/gmail/connection';
import { jsonError } from '@/lib/http';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';
import { logError, logWarn } from '@/lib/log';

export const runtime = 'nodejs';

/** Forgets the customer's Gmail permission. Works even when the Google settings are missing. */
export async function POST() {
  const { user } = await getCurrentUserAndProfile();
  if (!user) return jsonError(401, 'Please sign in first.');
  const db = createAdminSupabase();
  if (!db) return jsonError(503, 'Your account is not available right now. Please try again later.');
  try {
    const { revoked } = await disconnectGmail(db, user.id);
    if (!revoked) logWarn('gmail', 'removed here, but Google did not confirm the cancellation');
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError('gmail', 'disconnect failed', e);
    return jsonError(500, 'Gmail could not be disconnected. Please try again.');
  }
}
