import type { SupabaseClient } from '@supabase/supabase-js';
import { markOrderPaidAndCreateFulfillment, markOrderRefunded } from './fulfillment';
import type { PaymentAdapter } from './types';

export interface WebhookDeps {
  adapter: PaymentAdapter;
  admin: SupabaseClient | null;
  /** Tells the team. Must not hold up the answer to the gateway. */
  notify: (subject: string, lines: string[]) => void;
  ensureCampaign?: (fulfillmentId: string) => Promise<unknown>;
}

const reply = (body: Record<string, unknown>, status = 200) => Response.json(body, { status });

/**
 * One path for every gateway: check the signature on the raw body, find our order, check the amount,
 * then mark it paid or refunded. Repeated events change nothing.
 */
export async function handlePaymentWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  const { adapter, admin, notify } = deps;
  if (Number(req.headers.get('content-length') || 0) > 1_000_000) return reply({ error: 'Too large.' }, 413);
  const rawBody = await req.text();

  if (!(await adapter.verifyWebhookSignature(rawBody, req.headers))) {
    return reply({ error: 'Invalid webhook signature.' }, 401);
  }

  let event;
  try {
    event = await adapter.parsePaymentEvent(rawBody, req.headers);
  } catch {
    return reply({ error: 'Malformed webhook payload.' }, 400);
  }
  if (!admin) return reply({ error: 'Server database not configured.' }, 503);
  if (event.eventType === 'ignored') return reply({ ok: true, ignored: true, event: event.eventType });

  // Our own order id when the gateway sends it back, otherwise the gateway's id that we stored
  const [column, value] = event.orderId ? ['id', event.orderId] : ['provider_order_id', event.providerOrderId];
  if (!value) return reply({ ok: true, ignored: true, reason: 'No matching order ID in webhook.' });
  if (column === 'id' && !/^[0-9a-f-]{36}$/i.test(value)) return reply({ ok: true, ignored: true, reason: 'Order not found.' });

  const { data: order, error: findErr } = await admin
    .from('orders')
    .select('id, amount_inr, currency, status, provider_payment_id, payment_provider')
    .eq(column as string, value)
    .maybeSingle();
  if (findErr) return reply({ error: 'Could not read the order.' }, 500);
  if (!order) return reply({ ok: true, ignored: true, reason: 'Order not found.' });
  const orderId = order.id as string;

  if (event.eventType === 'paid') {
    if (order.status === 'refunded') return reply({ ok: true, ignored: true, reason: 'Order was refunded.' });

    // Never unlock an order unless the amount received is the amount we asked for
    const rightAmount = event.amountInr === order.amount_inr && (!event.currency || event.currency === order.currency);
    if (order.status !== 'paid' && !rightAmount) {
      const { error } = await admin
        .from('orders')
        .update({ status: 'pending_verification', raw_webhook_payload: event.rawPayload })
        .eq('id', orderId)
        .in('status', ['created', 'pending_verification', 'failed']);
      if (error) return reply({ error: error.message }, 500);
      notify('Payment amount does not match an order', [
        `Order: ${orderId}`,
        `Expected: ₹${order.amount_inr}`,
        `Received: ${event.amountInr ?? 'not stated'} ${event.currency ?? ''}`.trim(),
        'It is waiting in /admin. Check it by hand before approving.',
      ]);
      return reply({ ok: true, status: 'pending_verification', order_id: orderId });
    }

    const res = await markOrderPaidAndCreateFulfillment(
      { orderId, providerPaymentId: event.providerPaymentId, rawWebhookPayload: event.rawPayload },
      { admin, ensureCampaign: deps.ensureCampaign },
    );
    if (!res.ok) return reply({ error: res.error || 'Failed to fulfill order.' }, 500);
    if (order.status !== 'paid') {
      notify(`${order.payment_provider === 'razorpay_test' ? 'Test order' : 'Order'} paid: ₹${order.amount_inr}`, [`Order: ${orderId}`, 'Open /admin to follow the work.']);
    }
    return reply({ ok: true, status: 'paid', order_id: orderId });
  }

  if (event.eventType === 'refunded') {
    // A refund of some other payment must not cancel the one that paid for this order
    if (adapter.mode === 'razorpay' && order.provider_payment_id && event.providerPaymentId !== order.provider_payment_id) {
      return reply({ ok: true, ignored: true, reason: 'Refund is for a different payment.' });
    }
    const res = await markOrderRefunded(admin, orderId, event.rawPayload);
    if (!res.ok) return reply({ error: res.error || 'Could not record the refund.' }, 500);
    return reply({ ok: true, status: 'refunded', order_id: orderId });
  }

  // A late "failed" message must not undo a payment that already went through
  const { error } = await admin
    .from('orders')
    .update({ status: 'failed', raw_webhook_payload: event.rawPayload })
    .eq('id', orderId)
    .in('status', ['created', 'pending_verification', 'failed']);
  if (error) return reply({ error: error.message }, 500);
  return reply({ ok: true, status: 'failed', order_id: orderId });
}
