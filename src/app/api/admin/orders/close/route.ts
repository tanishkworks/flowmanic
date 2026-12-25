import { NextResponse } from 'next/server';
import { isOwner } from '@/lib/admin/owner';
import { markOrderRefunded } from '@/lib/payments/fulfillment';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** "reject": the money never arrived. "refund": the money was sent back, so the work stops too. */
export async function POST(req: Request) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !isOwner({ user, profile })) return NextResponse.json({ error: 'Only the team can do this.' }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { order_id?: unknown; action?: unknown };
  const id = String(body.order_id || '');
  const admin = createAdminSupabase();
  if (!admin) return NextResponse.json({ error: 'The database is not connected.' }, { status: 503 });
  if (!/^[0-9a-f-]{36}$/i.test(id) || (body.action !== 'reject' && body.action !== 'refund')) {
    return NextResponse.json({ error: 'Unknown request.' }, { status: 400 });
  }

  if (body.action === 'reject') {
    const { data, error } = await admin.from('orders').update({ status: 'failed' }).eq('id', id).eq('status', 'pending_verification').select('id');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data.length) return NextResponse.json({ error: 'This order is no longer waiting for a check.' }, { status: 409 });
    return NextResponse.json({ ok: true, status: 'failed' });
  }

  const { data: order } = await admin.from('orders').select('status, raw_webhook_payload').eq('id', id).maybeSingle();
  if (order?.status !== 'paid') return NextResponse.json({ error: 'Only a paid order can be marked as refunded.' }, { status: 409 });
  const res = await markOrderRefunded(admin, id, { ...(order.raw_webhook_payload ?? {}), refunded_by_hand_at: new Date().toISOString() });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 500 });
  return NextResponse.json({ ok: true, status: 'refunded' });
}
