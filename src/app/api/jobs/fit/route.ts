import { applicationsOpen } from '@/config/brand';
import { clientIp, hashIp, jsonError } from '@/lib/http';
import { fitOf, wantsFrom } from '@/lib/jobs/fit';
import type { PoolJob } from '@/lib/jobs/match';
import { readPool } from '@/lib/jobs/tick';
import { logError } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HOUR = 3_600_000;
let kept: { at: number; jobs: Promise<PoolJob[]> } | null = null;

/** Tells someone, before they pay, how many open jobs fit them today. Nothing they type is saved. */
export async function POST(req: Request) {
  if (!applicationsOpen) return jsonError(404, 'Not found.');
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return jsonError(403, 'Not allowed.');
  if (Number(req.headers.get('content-length') ?? 0) > 3000) return jsonError(413, 'Too large.');
  if (!(await rateLimit(`fit:${hashIp(clientIp(req))}`, 60, 3600)).ok) return jsonError(429, 'Please try again later.');
  const body = (await req.json().catch(() => null)) as { role?: unknown; places?: unknown; level?: unknown } | null;
  const wants = wantsFrom(body?.role, body?.places, body?.level);
  if (!wants.roles.length) return jsonError(400, 'Type a role first.');

  const admin = createAdminSupabase();
  if (!admin) return jsonError(503, 'The jobs could not be read.');
  try {
    if (!kept || Date.now() - kept.at > HOUR) kept = { at: Date.now(), jobs: readPool(admin, 50) };
    return Response.json(fitOf(wants, await kept.jobs), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    kept = null;
    logError('jobs', 'fit not counted', e);
    return jsonError(503, 'The jobs could not be read.');
  }
}
