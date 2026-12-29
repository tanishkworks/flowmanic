import { leadMeta, nextLead, readLead } from '@/lib/check-lead';
import { jsonError } from '@/lib/http';
import { logError } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Saves the score and the "may we contact you" answer of a signed-in person. The resume is never sent here. */
export async function POST(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return jsonError(403, 'Not allowed.');
  if (Number(req.headers.get('content-length') ?? 0) > 200) return jsonError(413, 'Too large.');
  const body = await req.json().catch(() => null);
  if (!nextLead(null, body)) return jsonError(400, 'Nothing to save.');
  try {
    const { data, error: unread } = (await (await createServerSupabase())?.auth.getUser()) ?? { data: { user: null }, error: null };
    const user = data.user;
    if (!user) return unread && unread.status !== 400 && unread.status !== 401 && unread.status !== 403 ? jsonError(503, 'Please try again.') : jsonError(401, 'Please sign in.');
    if (!(await rateLimit(`check:${user.id}`, 60, 3600)).ok) return jsonError(429, 'Too many tries. Please wait a little.');
    const lead = nextLead(readLead(user.app_metadata), body)!;
    const admin = createAdminSupabase();
    if (!admin) return jsonError(503, 'Please try again.');
    // Supabase merges the top level, so the sign-in provider stored beside this stays
    const { error } = await admin.auth.admin.updateUserById(user.id, { app_metadata: leadMeta(lead) });
    if (error) throw error;
    return Response.json({ contact: lead.contact }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    logError('check', 'not saved', e);
    return jsonError(503, 'Please try again.');
  }
}
