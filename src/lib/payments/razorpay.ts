import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brand } from '@/config/brand';
import type { OrderRow } from '@/lib/supabase/types';
import type {
  CreateCheckoutSessionInput,
  CreateCheckoutSessionResult,
  ParsedPaymentEvent,
  PaymentAdapter,
} from './types';

/**
 * Razorpay: Orders API + Standard Checkout.
 * https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps
 * Amounts at Razorpay are in paise (₹1 = 100). Ours are in rupees.
 */
const API = 'https://api.razorpay.com/v1';

/** How an order remembers which keys it was made with. A test order can never count as a real one. */
export const RAZORPAY = 'razorpay';
export const RAZORPAY_TEST = 'razorpay_test';
const isRazorpay = (provider: string) => provider === RAZORPAY || provider === RAZORPAY_TEST;

function keys(test: boolean): { id: string; secret: string } | null {
  const id = (test ? process.env.RAZORPAY_TEST_KEY_ID : process.env.RAZORPAY_KEY_ID)?.trim() ?? '';
  const secret = (test ? process.env.RAZORPAY_TEST_KEY_SECRET : process.env.RAZORPAY_KEY_SECRET)?.trim() ?? '';
  // Keys pasted into the wrong box: test keys in the real shop would hand out orders for free
  if (!secret || !id.startsWith(test ? 'rzp_test_' : 'rzp_live_')) return null;
  return { id, secret };
}

/** Both keys and the webhook secret are needed. Without the secret, refunds and closed browser tabs would go unnoticed. */
export function isRazorpayConfigured(test = false): boolean {
  return Boolean(keys(test) && process.env.RAZORPAY_WEBHOOK_SECRET);
}

/** True when `signature` is the hex HMAC-SHA256 of `message`. Takes the same time whether it matches or not. */
export function hmacMatches(message: string, signature: string, secret: string | undefined): boolean {
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(message, 'utf8').digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export interface RazorpayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  captured?: boolean;
  amount_refunded?: number;
  refund_status?: string | null;
}

async function api<T>(path: string, init: RequestInit, fetchFn: typeof fetch, test: boolean): Promise<T> {
  const k = keys(test);
  const auth = Buffer.from(`${k?.id}:${k?.secret}`).toString('base64');
  const res = await fetchFn(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null)) as { error?: { code?: string; description?: string } } | null;
    throw new Error(`Razorpay ${path.split('/')[1]} ${res.status}: ${detail?.error?.description ?? 'no details'}`);
  }
  return (await res.json()) as T;
}

export async function createRazorpayCheckout(
  input: CreateCheckoutSessionInput,
  fetchFn: typeof fetch = fetch,
): Promise<CreateCheckoutSessionResult> {
  const test = Boolean(input.test);
  const key = keys(test);
  if (!key || !isRazorpayConfigured(test)) throw new Error('Payments are not open yet. Please check back soon.');
  const amountPaise = Math.round(input.amountInr * 100);

  let providerOrderId = input.providerOrderId || '';
  if (!providerOrderId) {
    try {
      const created = await api<{ id?: string; amount?: number; currency?: string }>(
        '/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: input.orderId,
            notes: { order_id: input.orderId, plan: input.planSlug },
          }),
        },
        fetchFn,
        test,
      );
      if (!created.id || created.amount !== amountPaise || created.currency !== 'INR') {
        throw new Error('Razorpay returned an order that does not match ours');
      }
      providerOrderId = created.id;
    } catch (err) {
      console.error('[razorpay] order not created:', err instanceof Error ? err.message : 'unknown error');
      throw new Error('We could not start the payment. No money was taken. Please try again in a minute.');
    }
  }

  return {
    mode: 'razorpay',
    provider: test ? RAZORPAY_TEST : RAZORPAY,
    orderId: input.orderId,
    providerOrderId,
    razorpay: {
      keyId: key.id,
      orderId: providerOrderId,
      amountPaise,
      currency: 'INR',
      name: brand.name,
      description: input.planName,
      prefill: { name: input.userName || '', email: input.userEmail, contact: input.userWhatsapp || '' },
    },
    message: test
      ? 'Test order: only the team sees this and no real money moves.'
      : 'Pay by UPI, card or net banking in the Razorpay window. Your order is confirmed as soon as the payment goes through.',
  };
}

/** Stores the Razorpay order on our order. False means another tab stored one first. */
export async function saveProviderOrder(admin: SupabaseClient, orderId: string, providerOrderId: string, provider = RAZORPAY): Promise<boolean> {
  const save = () =>
    admin
      .from('orders')
      .update({ provider_order_id: providerOrderId, payment_provider: provider })
      .eq('id', orderId)
      .eq('status', 'created');
  // Two plain updates, because the database API mishandles an "or" filter on an update.
  // The second covers an order that was started while another payment mode was on.
  for (const query of [save().is('provider_order_id', null), save().neq('payment_provider', provider)]) {
    const { data, error } = await query.select('id');
    if (error) throw new Error('We could not start the payment. No money was taken. Please try again in a minute.');
    if (data?.length) return true;
  }
  return false;
}

function parseEvent(rawBody: string): Omit<ParsedPaymentEvent, 'verified'> {
  const json = JSON.parse(rawBody) as {
    event?: string;
    payload?: { payment?: { entity?: RazorpayPayment } };
  } & Record<string, unknown>;
  const payment = json.payload?.payment?.entity;

  let eventType: ParsedPaymentEvent['eventType'] = 'ignored';
  if ((json.event === 'order.paid' || json.event === 'payment.captured') && payment?.status === 'captured') {
    eventType = 'paid';
  } else if (
    json.event === 'refund.processed' &&
    // Razorpay also refunds payments it never captured. Those did not pay for anything.
    payment?.captured === true &&
    (payment.refund_status === 'full' || (payment.amount_refunded ?? 0) >= payment.amount)
  ) {
    eventType = 'refunded';
  }
  // payment.failed is ignored on purpose: the customer can try again on the same order

  return {
    eventType,
    providerOrderId: payment?.order_id || undefined,
    providerPaymentId: payment?.id,
    amountInr: typeof payment?.amount === 'number' ? payment.amount / 100 : undefined,
    currency: payment?.currency,
    rawPayload: json,
  };
}

function signatureIsValid(rawBody: string, headers: Headers): boolean {
  return hmacMatches(rawBody, headers.get('x-razorpay-signature') || '', process.env.RAZORPAY_WEBHOOK_SECRET);
}

export const razorpayAdapter: PaymentAdapter = {
  mode: 'razorpay',
  providerName: 'razorpay',
  createCheckoutSession: (input) => createRazorpayCheckout(input),
  verifyWebhookSignature: async (rawBody, headers) => signatureIsValid(rawBody, headers),
  parsePaymentEvent: async (rawBody, headers) => ({ verified: signatureIsValid(rawBody, headers), ...parseEvent(rawBody) }),
};

export interface ConfirmDeps {
  admin: SupabaseClient;
  fulfil: (params: {
    orderId: string;
    providerPaymentId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  fetchFn?: typeof fetch;
}

export interface ConfirmResult {
  httpStatus: number;
  body: { ok?: true; status?: 'paid' | 'confirming'; error?: string };
  /** True only for the call that turned the order into a paid one. */
  newlyPaid?: { amountInr: number };
}

/**
 * The browser says it paid. Believe it only if the signature fits the Razorpay order stored on our side,
 * the order belongs to this customer, and Razorpay itself reports the full amount as captured.
 */
export async function confirmRazorpayPayment(
  input: { userId: string; orderId: string; paymentId: string; signature: string },
  deps: ConfirmDeps,
): Promise<ConfirmResult> {
  const refuse = (httpStatus: number, error: string): ConfirmResult => ({ httpStatus, body: { error } });
  if (!/^[0-9a-f-]{36}$/i.test(input.orderId) || !/^pay_[A-Za-z0-9]{6,40}$/.test(input.paymentId)) {
    return refuse(400, 'These payment details are not valid.');
  }

  const { data, error } = await deps.admin
    .from('orders')
    .select('*')
    .eq('id', input.orderId)
    .eq('user_id', input.userId)
    .maybeSingle();
  if (error) return refuse(500, 'We could not check your payment yet. Your order will update by itself if the payment went through.');
  const order = data as OrderRow | null;
  if (!order || !isRazorpay(order.payment_provider) || !order.provider_order_id) return refuse(404, 'Order not found.');

  const test = order.payment_provider === RAZORPAY_TEST;
  if (!hmacMatches(`${order.provider_order_id}|${input.paymentId}`, input.signature, keys(test)?.secret)) {
    return refuse(400, 'We could not confirm this payment. Please email us if money left your account.');
  }
  if (order.status === 'paid') return { httpStatus: 200, body: { ok: true, status: 'paid' } };
  if (order.status === 'refunded') return refuse(409, 'This order was refunded.');

  let payment: RazorpayPayment;
  try {
    payment = await api<RazorpayPayment>(`/payments/${input.paymentId}`, { method: 'GET' }, deps.fetchFn ?? fetch, test);
  } catch (err) {
    console.error('[razorpay] payment not checked:', err instanceof Error ? err.message : 'unknown error');
    return { httpStatus: 202, body: { ok: true, status: 'confirming' } };
  }

  if (payment.id !== input.paymentId || payment.order_id !== order.provider_order_id) {
    return refuse(400, 'This payment belongs to a different order.');
  }
  if (payment.amount !== order.amount_inr * 100 || payment.currency !== 'INR') {
    return refuse(400, 'The amount paid does not match this order. Please email us so we can sort it out.');
  }
  // 'authorized' means the bank said yes but the money is not ours yet. The webhook finishes it.
  if (payment.status === 'authorized' || payment.status === 'created') {
    return { httpStatus: 202, body: { ok: true, status: 'confirming' } };
  }
  if (payment.status !== 'captured') return refuse(400, 'This payment did not go through.');

  const res = await deps.fulfil({ orderId: order.id, providerPaymentId: payment.id });
  if (!res.ok) {
    console.error('[razorpay] paid order not recorded:', res.error);
    return { httpStatus: 202, body: { ok: true, status: 'confirming' } };
  }
  return { httpStatus: 200, body: { ok: true, status: 'paid' }, newlyPaid: { amountInr: order.amount_inr } };
}
