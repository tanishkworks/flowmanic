import { isUuid } from '@/lib/admin/orders';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { cleanReference, referenceTaken } from '@/lib/payments/orders';
import { markOrderPaidAndCreateFulfillment } from '@/lib/payments/fulfillment';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

/**
 * The owner has seen the money in the bank. Also takes a rejected payment that arrived after all, and a paid order
 * whose work was never made. With `reference` the owner enters a payment for a customer who never sent theirs. Razorpay confirms its own payments, so an unpaid Razorpay order is not approved by hand.
 */
export const POST = ownerRoute(async ({ admin, body }) => {
  const id = body.order_id;
  if (!isUuid(id)) throw new OwnerError('Unknown order. Refresh the page and try again.');
  const { data: order, error } = await admin.from('orders').select('status,payment_provider,payment_reference').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) throw new OwnerError('This order no longer exists.', 404);
  if (body.reference !== undefined) {
    const reference = cleanReference(body.reference);
    if (!reference) throw new OwnerError('The reference has 12 digits. Copy it from the payment in your bank or UPI app.');
    if (String(order.payment_provider).startsWith('razorpay') || !['created', 'failed'].includes(order.status)) throw new OwnerError('This order does not take a reference now. Refresh the page to see what changed.', 409);
    if (await referenceTaken(admin, reference, id)) throw new OwnerError('This reference is already on another order. Nothing was approved.', 409);
    const { data: saved, error: failed } = await admin.from('orders').update({ payment_reference: reference, status: 'pending_verification' }).eq('id', id).eq('status', order.status).select('id');
    if (failed) throw new Error(failed.message);
    if (!saved.length) throw new OwnerError('This order changed a moment ago. Refresh the page.', 409);
    order.status = 'pending_verification';
  }
  const byHand = !String(order.payment_provider).startsWith('razorpay') && order.payment_reference;
  const allowed = order.status === 'paid' || order.status === 'pending_verification' || (order.status === 'failed' && byHand);
  if (!allowed) throw new OwnerError('This order is not waiting for a payment check. Refresh the page to see what changed.', 409);
  // Two waiting orders may carry the same reference. The first one approved keeps it.
  if (byHand && order.status !== 'paid' && (await referenceTaken(admin, order.payment_reference, id, ['paid', 'refunded']))) {
    throw new OwnerError('Another order was already paid with this reference, so this one was not approved. Reject it, and the customer can send the right reference on the same order.', 409);
  }

  const res = await markOrderPaidAndCreateFulfillment({ orderId: id }, { admin });
  if (!res.ok) {
    logError('admin', 'approve failed', res.error);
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
