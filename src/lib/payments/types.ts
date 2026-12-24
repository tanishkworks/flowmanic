import type { IntakeData, PlanSlug } from '@/lib/supabase/types';

export type PaymentMode = 'gateway_api' | 'hosted_link' | 'upi_verified' | 'razorpay';

export interface CreateCheckoutSessionInput {
  orderId: string;
  planSlug: PlanSlug;
  planName: string;
  amountInr: number;
  currency: 'INR';
  userId: string;
  userEmail: string;
  userName?: string;
  userWhatsapp?: string;
  hostedCheckoutUrl?: string | null;
  intakeData?: IntakeData;
  returnUrl: string;
  /** Use Razorpay's test keys: no real money moves. */
  test?: boolean;
  /** Set when this order already has one at the gateway, so coming back to pay does not create a second. */
  providerOrderId?: string | null;
}

export interface CreateCheckoutSessionResult {
  mode: PaymentMode;
  provider: string;
  orderId: string;
  providerOrderId?: string;
  redirectUrl?: string;
  upi?: {
    upiId: string;
    payeeName: string;
    amountInr: number;
    note: string;
    deepLink: string;
    /** The same link as a QR code picture, for paying from a computer. */
    qr: string;
  };
  /** What the browser needs to open Razorpay Checkout. Nothing here is secret. */
  razorpay?: {
    keyId: string;
    orderId: string;
    amountPaise: number;
    currency: 'INR';
    name: string;
    description: string;
    prefill: { name: string; email: string; contact: string };
  };
  message?: string;
}

export interface ParsedPaymentEvent {
  verified: boolean;
  eventType: 'paid' | 'failed' | 'refunded' | 'ignored';
  orderId?: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  amountInr?: number;
  /** Only set when the gateway states it. */
  currency?: string;
  rawPayload: Record<string, unknown>;
}

export interface PaymentAdapter {
  readonly mode: PaymentMode;
  readonly providerName: string;
  createCheckoutSession(input: CreateCheckoutSessionInput): Promise<CreateCheckoutSessionResult>;
  verifyWebhookSignature(rawBody: string, headers: Headers): Promise<boolean>;
  parsePaymentEvent(rawBody: string, headers: Headers): Promise<ParsedPaymentEvent>;
}
