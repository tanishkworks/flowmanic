import crypto from 'node:crypto';
import qrcode from 'qrcode-generator';
import { brand, planMap } from '@/config/brand';
import { ordersOpen } from '@/config/siteMode';
import { isSupabaseAdminConfigured } from '@/lib/supabase/server';
import { isRazorpayConfigured, razorpayAdapter } from './razorpay';
import type {
  CreateCheckoutSessionInput,
  CreateCheckoutSessionResult,
  ParsedPaymentEvent,
  PaymentAdapter,
  PaymentMode,
} from './types';

/**
 * Determine active payment mode from env.
 * Defaults to 'upi_verified' (Mode C) when no external gateway or hosted link is configured.
 * Supported values for PAYMENT_PROVIDER:
 *   - 'gateway_api'  (Mode A: third-party gateway API with HMAC webhooks)
 *   - 'hosted_link'  (Mode B: external hosted checkout URLs stored on plans.checkout_url)
 *   - 'upi_verified' (Mode C: dynamic UPI QR/ID + UTR/screenshot verification in /admin)
 *   - 'razorpay'     (Razorpay Checkout, paid orders are confirmed automatically)
 *
 * While Razorpay is chosen but its live keys are missing, customers pay by UPI if a UPI ID is set.
 */
export function getActivePaymentMode(test = false): PaymentMode {
  const raw = (process.env.PAYMENT_PROVIDER || '').trim().toLowerCase();
  if (raw === 'razorpay' && !test && !isRazorpayConfigured() && brand.upiId) return 'upi_verified';
  if (raw === 'gateway_api' || raw === 'hosted_link' || raw === 'upi_verified' || raw === 'razorpay') {
    return raw;
  }
  return 'upi_verified';
}

/** False until real payment details are configured, so checkout never sends money to a placeholder. */
export function isPaymentConfigured(hostedCheckoutUrl?: string | null, test = false): boolean {
  const mode = getActivePaymentMode(test);
  if (mode === 'razorpay') return isRazorpayConfigured(test);
  if (test) return false;
  // Without the webhook secret a payment could never be confirmed
  const confirms = Boolean(process.env.PAYMENT_WEBHOOK_SECRET);
  // A UPI ID does not help here, because the adapter sends the customer to the gateway or the link and not to UPI
  if (mode === 'gateway_api' && process.env.PAYMENT_GATEWAY_BASE_URL && process.env.PAYMENT_GATEWAY_API_KEY) return confirms;
  if (mode === 'hosted_link' && hostedCheckoutUrl) return confirms;
  return Boolean(brand.upiId);
}

/** True when a customer can really order the rewrite now: an order can be saved and paid. */
export function isCheckoutOpen(): boolean {
  return ordersOpen && isSupabaseAdminConfigured() && isPaymentConfigured(planMap.resume_remake.checkoutUrl);
}

/** What this person may do at checkout: pay for real, place a test order (team only, before opening), or nothing. */
export function checkoutFor(email: string | null | undefined, hostedCheckoutUrl?: string | null): 'live' | 'test' | null {
  if (!isSupabaseAdminConfigured()) return null;
  if (ordersOpen) return isPaymentConfigured(hostedCheckoutUrl) ? 'live' : null;
  const team = Boolean(email && brand.adminEmails.includes(email.toLowerCase()));
  if (!team) return null;
  if (isPaymentConfigured(null, true)) return 'test';
  // UPI has no practice mode, so the team can try the real thing before opening
  return brand.upiId && getActivePaymentMode() === 'upi_verified' ? 'live' : null;
}

function buildUpiDeepLink(params: { upiId: string; payeeName: string; amountInr: number; note: string }): string {
  const qs = new URLSearchParams({
    pa: params.upiId,
    pn: params.payeeName,
    am: String(params.amountInr),
    cu: 'INR',
    tn: params.note,
  });
  // Some UPI apps show a plus sign where a space should be
  return `upi://pay?${qs.toString().replace(/\+/g, '%20')}`;
}

function qrPicture(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(6, 24);
}

function timingSafeHexEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'utf8');
    const bb = Buffer.from(b, 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

/**
 * Shared HMAC-SHA256 webhook signature verifier.
 * Drop your gateway's exact signature header name into PAYMENT_WEBHOOK_SIGNATURE_HEADER
 * (default: 'x-webhook-signature') and secret into PAYMENT_WEBHOOK_SECRET.
 */
async function verifyHmacWebhook(rawBody: string, headers: Headers): Promise<boolean> {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return false;

  const headerName = (process.env.PAYMENT_WEBHOOK_SIGNATURE_HEADER || 'x-webhook-signature').toLowerCase();
  const signature = headers.get(headerName) || '';
  if (!signature) return false;

  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return timingSafeHexEqual(signature.replace(/^sha256=/, ''), expected);
}

/**
 * MODE A — Plug-and-play third-party payment gateway API adapter.
 * Wire Cashfree, PhonePe PG, PayU, Easebuzz, Stripe, Dodo, or Payoneer Checkout here
 * using PAYMENT_GATEWAY_BASE_URL, PAYMENT_GATEWAY_API_KEY, and PAYMENT_GATEWAY_API_SECRET.
 */
const gatewayApiAdapter: PaymentAdapter = {
  mode: 'gateway_api',
  providerName: process.env.PAYMENT_GATEWAY_NAME || 'custom_gateway',

  async createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CreateCheckoutSessionResult> {
    const apiUrl = process.env.PAYMENT_GATEWAY_BASE_URL;
    const apiKey = process.env.PAYMENT_GATEWAY_API_KEY;

    if (!apiUrl || !apiKey) {
      // Safe fallback to Mode C instructions if gateway keys are not yet configured
      return upiVerifiedAdapter.createCheckoutSession(input);
    }

    const res = await fetch(`${apiUrl.replace(/\/$/, '')}/checkout/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        order_id: input.orderId,
        amount: input.amountInr,
        currency: input.currency,
        customer: {
          id: input.userId,
          email: input.userEmail,
          name: input.userName || input.userEmail,
          phone: input.userWhatsapp || '',
        },
        description: `${brand.name} — ${input.planName}`,
        return_url: input.returnUrl,
        metadata: {
          plan_slug: input.planSlug,
          order_id: input.orderId,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Payment gateway session creation failed (${res.status}): ${detail.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      id?: string;
      order_id?: string;
      checkout_url?: string;
      payment_link?: string;
      url?: string;
    };

    return {
      mode: 'gateway_api',
      provider: this.providerName,
      orderId: input.orderId,
      providerOrderId: data.id || data.order_id,
      redirectUrl: data.checkout_url || data.payment_link || data.url,
    };
  },

  verifyWebhookSignature: verifyHmacWebhook,

  async parsePaymentEvent(rawBody: string, headers: Headers): Promise<ParsedPaymentEvent> {
    const verified = await verifyHmacWebhook(rawBody, headers);
    const json = JSON.parse(rawBody || '{}') as Record<string, unknown>;
    const data = (typeof json.data === 'object' && json.data !== null ? json.data : json) as Record<string, unknown>;
    const rawEvent = String(json.event || json.type || data.status || '').toLowerCase();

    let eventType: ParsedPaymentEvent['eventType'] = 'ignored';
    // Check bad outcomes first: words like "unpaid" and "unsuccessful" contain "paid" and "success"
    if (/refund/.test(rawEvent)) eventType = 'refunded';
    else if (/(fail|declined|expired|cancel|unsuccess)/.test(rawEvent)) eventType = 'failed';
    else if (/unpaid|pending/.test(rawEvent)) eventType = 'ignored';
    else if (/(paid|succeeded|success|captured|completed)/.test(rawEvent)) eventType = 'paid';

    const meta = (typeof data.metadata === 'object' && data.metadata !== null ? data.metadata : {}) as Record<
      string,
      unknown
    >;

    return {
      verified,
      eventType,
      orderId: String(meta.order_id || data.order_id || json.order_id || '') || undefined,
      providerOrderId: String(data.provider_order_id || data.id || '') || undefined,
      providerPaymentId: String(data.payment_id || data.transaction_id || '') || undefined,
      amountInr: Number(data.amount_inr || data.amount || 0) || undefined,
      currency: typeof data.currency === 'string' && data.currency ? data.currency.toUpperCase() : undefined,
      rawPayload: json,
    };
  },
};

/**
 * MODE B — External hosted payment link adapter.
 * Uses per-plan checkout URLs stored in Supabase `plans.checkout_url` (or brand.ts env defaults).
 * Appends order_id and user email as query parameters when supported.
 */
const hostedLinkAdapter: PaymentAdapter = {
  mode: 'hosted_link',
  providerName: 'hosted_link',

  async createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CreateCheckoutSessionResult> {
    const base = input.hostedCheckoutUrl;
    if (!base) {
      return upiVerifiedAdapter.createCheckoutSession(input);
    }

    const url = new URL(base);
    url.searchParams.set('order_id', input.orderId);
    url.searchParams.set('email', input.userEmail);
    url.searchParams.set('amount', String(input.amountInr));

    return {
      mode: 'hosted_link',
      provider: 'hosted_link',
      orderId: input.orderId,
      redirectUrl: url.toString(),
    };
  },

  verifyWebhookSignature: verifyHmacWebhook,

  async parsePaymentEvent(rawBody: string, headers: Headers): Promise<ParsedPaymentEvent> {
    return gatewayApiAdapter.parsePaymentEvent(rawBody, headers);
  },
};

/**
 * MODE C — Zero-friction Day-1 UPI Verified mode.
 * Returns a dynamic UPI ID, payee name, exact amount, and mobile UPI deep link.
 * Customers submit their UTR / transaction ref or payment screenshot; admin approves in /admin.
 */
const upiVerifiedAdapter: PaymentAdapter = {
  mode: 'upi_verified',
  providerName: 'upi_verified',

  async createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CreateCheckoutSessionResult> {
    const note = `${brand.name} ${input.planSlug} ${input.orderId.slice(0, 8)}`;
    const upiId = brand.upiId;
    const payeeName = brand.upiPayeeName;
    const deepLink = buildUpiDeepLink({
      upiId,
      payeeName,
      amountInr: input.amountInr,
      note,
    });

    return {
      mode: 'upi_verified',
      provider: 'upi_verified',
      orderId: input.orderId,
      upi: {
        upiId,
        payeeName,
        amountInr: input.amountInr,
        note,
        deepLink,
        qr: qrPicture(deepLink),
      },
      message: `Pay the exact amount, then send us the 12-digit reference (UTR) your UPI app shows after paying. A person checks it within ${brand.paymentCheckHours} hours, and your rewrite starts then. You can come back to this step from your dashboard.`,
    };
  },

  verifyWebhookSignature: verifyHmacWebhook,

  async parsePaymentEvent(rawBody: string, headers: Headers): Promise<ParsedPaymentEvent> {
    return gatewayApiAdapter.parsePaymentEvent(rawBody, headers);
  },
};

export function getPaymentAdapter(mode: PaymentMode = getActivePaymentMode()): PaymentAdapter {
  switch (mode) {
    case 'gateway_api':
      return gatewayApiAdapter;
    case 'hosted_link':
      return hostedLinkAdapter;
    case 'razorpay':
      return razorpayAdapter;
    case 'upi_verified':
    default:
      return upiVerifiedAdapter;
  }
}
