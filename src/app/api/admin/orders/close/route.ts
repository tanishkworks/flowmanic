import { formatInr } from '@/config/brand';
import { isUuid, planName } from '@/lib/admin/orders';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { type ClosedOrder, emailCustomer, refundedEmail, rejectedEmail } from '@/lib/customer-mail';
import { markOrderRefunded } from '@/lib/payments/fulfillment';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

/**
 * "reject": the money was not found. "refund": the money was sent back, so the work stops too.
 * Both email the customer once. `emailed` is left out when no email was due.
 */
export const POST = ownerRoute(async ({ admin, body }) => {
  const id = body.order_id;
  if (!isUuid(id) || (body.action !== 'reject' && body.action !== 'refund')) throw new OwnerError('Unknown request. Refresh the page and try again.');

  const { data: order, error } = await admin.from('orders').select('user_id,plan_slug,amount_inr,payment_reference,status,raw_webhook_payload').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) throw new OwnerError('This order no longer exists.', 404);
  const tell = async (make: (o: ClosedOrder) => readonly [string, readonly string[]]) => {
    const { data: customer } = await admin.from('profiles').select('email').eq('id', order.user_id).maybeSingle();
    return emailCustomer(customer?.email, ...make({ id, slug: order.plan_slug, plan: planName(order.plan_slug), amount: formatInr(order.amount_inr), reference: order.payment_reference }));
  };

  if (body.action === 'reject') {
    const { data, error: failed } = await admin.from('orders').update({ status: 'failed' }).eq('id', id).eq('status', 'pending_verification').select('id');
    if (failed) throw new Error(failed.message);
    if (!data.length) throw new OwnerError('This order is no longer waiting for a check. Refresh the page.', 409);
    return { status: 'failed', emailed: await tell(rejectedEmail) };
  }

  // An order that is already refunded passes too, so pressing again can finish stopping the work
  if (!['pending_verification', 'paid', 'refunded'].includes(order.status)) throw new OwnerError('Only an order with a payment can be marked as refunded. Refresh the page.', 409);
  const res = await markOrderRefunded(admin, id, { ...(order.raw_webhook_payload ?? {}), refunded_by_hand_at: new Date().toISOString() });
  // The order may be saved as refunded although a later step failed, and the next press sends no email
  const saved = res.ok || (await admin.from('orders').select('status').eq('id', id).maybeSingle()).data?.status === 'refunded';
  const emailed = saved && order.status !== 'refunded' ? await tell(refundedEmail) : undefined;
  if (!res.ok) {
    logError('admin', 'refund failed', res.error);
    throw new OwnerError('Not everything was saved, and work on this order may still be running. Press the button again.', 500);
  }
  return { status: 'refunded', emailed };
});
