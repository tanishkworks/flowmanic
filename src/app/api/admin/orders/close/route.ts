import { isUuid } from '@/lib/admin/orders';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { markOrderRefunded } from '@/lib/payments/fulfillment';

export const runtime = 'nodejs';

/** "reject": the money never arrived. "refund": the money was sent back, so the work stops too. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const id = body.order_id;
  if (!isUuid(id) || (body.action !== 'reject' && body.action !== 'refund')) throw new OwnerError('Unknown request. Refresh the page and try again.');

  if (body.action === 'reject') {
    const { data, error } = await admin.from('orders').update({ status: 'failed' }).eq('id', id).eq('status', 'pending_verification').select('id');
    if (error) throw new Error(error.message);
    if (!data.length) throw new OwnerError('This order is no longer waiting for a check. Refresh the page.', 409);
    return { status: 'failed' };
  }

  const { data: order, error } = await admin.from('orders').select('status,raw_webhook_payload').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  // An order that is already refunded passes too, so pressing again can finish stopping the work
  if (order?.status !== 'paid' && order?.status !== 'refunded') throw new OwnerError('Only a paid order can be marked as refunded. Refresh the page.', 409);
  const res = await markOrderRefunded(admin, id, { ...(order.raw_webhook_payload ?? {}), refunded_by_hand_at: new Date().toISOString() });
  if (!res.ok) {
    console.error('[admin] refund failed:', res.error);
    throw new OwnerError('Not everything was saved, and work on this order may still be running. Press the button again.', 500);
  }
  return { status: 'refunded' };
});
