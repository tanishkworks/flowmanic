import { isUuid } from '@/lib/admin/orders';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { markOrderPaidAndCreateFulfillment } from '@/lib/payments/fulfillment';

export const runtime = 'nodejs';

/**
 * The owner has seen the money in the bank. Also takes a rejected payment that arrived after all, and a paid order
 * whose work was never made. Razorpay confirms its own payments, so an unpaid Razorpay order is not approved by hand.
 */
export const POST = ownerRoute(async ({ admin, body }) => {
  const id = body.order_id;
  if (!isUuid(id)) throw new OwnerError('Unknown order. Refresh the page and try again.');
  const { data: order, error } = await admin.from('orders').select('status,payment_provider,payment_reference').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) throw new OwnerError('This order no longer exists.', 404);
  const byHand = !String(order.payment_provider).startsWith('razorpay') && order.payment_reference;
  const allowed = order.status === 'paid' || order.status === 'pending_verification' || (order.status === 'failed' && byHand);
  if (!allowed) throw new OwnerError('This order is not waiting for a payment check. Refresh the page to see what changed.', 409);

  const res = await markOrderPaidAndCreateFulfillment({ orderId: id }, { admin });
  if (!res.ok) {
    console.error('[admin] approve failed:', res.error);
    const { data: now } = await admin.from('orders').select('status').eq('id', id).maybeSingle();
    throw new OwnerError(
      now?.status === 'paid'
        ? 'The payment is saved, but the work was not created. Find the order under "All orders" and press "Create the work".'
        : 'The payment was not approved. Refresh the page and try again.',
      500,
    );
  }
  return { status: 'paid', emailed: res.emailed };
});
