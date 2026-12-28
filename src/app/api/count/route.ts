import { isCounted } from '@/lib/counts';
import { clientIp, hashIp, jsonError } from '@/lib/http';
import { logError } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

/** Adds one to a daily total. The address is used only to slow down repeats, and is not stored with the number. */
export async function POST(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return jsonError(403, 'Not allowed.');
  if (Number(req.headers.get('content-length') ?? 0) > 200) return jsonError(413, 'Too large.');
  const body = (await req.json().catch(() => null)) as { what?: unknown } | null;
  if (!isCounted(body?.what)) return jsonError(400, 'Nothing to count.');
  // Phones on one mobile network often share an address, so this is generous
  if (!(await rateLimit(`count:${hashIp(clientIp(req))}`, 200, 3600)).ok) return done();

  const admin = createAdminSupabase();
  if (!admin) return done();
  try {
    const { error } = await admin.rpc('count_one', { what: body!.what });
    if (error) logError('count', 'not saved', new Error(error.message));
  } catch (e) {
    logError('count', 'not saved', e);
  }
  return done();
}
