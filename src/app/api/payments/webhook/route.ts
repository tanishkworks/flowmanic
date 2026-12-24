import { after } from 'next/server';
import { alertTeam } from '@/lib/alerts';
import { getPaymentAdapter } from '@/lib/payments/adapter';
import { handlePaymentWebhook } from '@/lib/payments/webhook';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Webhook for the payment mode that is switched on. Razorpay also has its own address, /api/payments/razorpay/webhook. */
export async function POST(req: Request) {
  return handlePaymentWebhook(req, {
    adapter: getPaymentAdapter(),
    admin: createAdminSupabase(),
    notify: (subject, lines) => after(() => alertTeam(subject, lines)),
  });
}
