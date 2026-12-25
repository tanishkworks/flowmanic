import { NextResponse } from 'next/server';
import { googleSignIn } from '@/config/siteMode';
import { checkConnections, problemsFirst } from '@/lib/admin/connections';
import { ownerRoute, OwnerError } from '@/lib/admin/owner';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Asks every service whether it works right now. It only reads. */
export const GET = ownerRoute(async () => {
  const limit = await rateLimit('admin-connections', 20, 60);
  if (!limit.ok) throw new OwnerError('You checked many times in a row. Wait a minute, then check again.', 429);
  const services = problemsFirst(await checkConnections(process.env, { googleSignIn }));
  return NextResponse.json({ services, checkedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
});
