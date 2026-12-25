import { NextResponse } from 'next/server';
import { isOwner } from '@/lib/admin/owner';
import { markOrderPaidAndCreateFulfillment } from '@/lib/payments/fulfillment';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !isOwner({ user, profile })) {
    return NextResponse.json({ error: 'Forbidden — admin access required.' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { order_id?: string };
  const orderId = (body.order_id || '').trim();
  if (!orderId) {
    return NextResponse.json({ error: 'order_id is required.' }, { status: 400 });
  }

  const res = await markOrderPaidAndCreateFulfillment({ orderId });
  if (!res.ok) {
    return NextResponse.json({ error: res.error || 'Failed to approve order.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, order: res.order });
}
