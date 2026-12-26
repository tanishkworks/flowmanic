import { after } from 'next/server';
import { alertTeam } from '@/lib/alerts';
import { getPaymentAdapter } from '@/lib/payments/adapter';
import { handlePaymentWebhook } from '@/lib/payments/webhook';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Webhook for the payment mode that is switched on. Razorpay also has its own address, /api/payments/razorpay/webhook. */
export async function POST(req: Request) {
  const adapter = getPaymentAdapter();
  // Without a secret no signature can be right, so the message is refused before it is read
  if (!(adapter.mode === 'razorpay' ? process.env.RAZORPAY_WEBHOOK_SECRET : process.env.PAYMENT_WEBHOOK_SECRET)) {
    return Response.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }
  return handlePaymentWebhook(req, {
    adapter,
    admin: createAdminSupabase(),
    notify: (subject, lines) => after(() => alertTeam(subject, lines)),
  });
}
