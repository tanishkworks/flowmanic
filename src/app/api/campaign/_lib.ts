import { NextResponse } from 'next/server';
import { isOwner } from '@/lib/admin/owner';
import { PortalError } from '@/lib/apply/campaign';
import { rateLimit } from '@/lib/rate-limit';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { logError } from '@/lib/log';

type Ctx = { params: Promise<{ id: string }> };
type Work = (args: { userId: string; isAdmin: boolean; id: string; body: Record<string, unknown> }) => Promise<unknown>;

/** Login check, JSON reading and error messages, the same for every portal route. */
export function portalRoute(work: Work, opts: { admin?: boolean; perMinute?: number } = {}) {
  return async (req: Request, { params }: Ctx): Promise<Response> => {
    try {
      const { user, profile } = await getCurrentUserAndProfile();
      if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
      const owner = isOwner({ user, profile });
      if (opts.admin && !owner) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
      const limit = await rateLimit(`portal:${user.id}:${opts.perMinute ?? 'std'}`, opts.perMinute ?? 120, 60);
      if (!limit.ok) return NextResponse.json({ error: 'That was a lot at once. Please wait a minute and try again.' }, { status: 429 });
      const raw = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
      const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const out = await work({ userId: user.id, isAdmin: owner, id: (await params).id, body });
      return out instanceof Response ? out : NextResponse.json({ ok: true, ...(out as object | undefined) });
    } catch (e) {
      if (e instanceof PortalError) return NextResponse.json({ error: e.message }, { status: e.status });
      logError('portal', 'failed', e);
      return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 });
    }
  };
}
