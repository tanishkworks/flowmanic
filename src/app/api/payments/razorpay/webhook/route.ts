import { after } from 'next/server';
import { alertTeam } from '@/lib/alerts';
import { getPaymentAdapter } from '@/lib/payments/adapter';
import { handlePaymentWebhook } from '@/lib/payments/webhook';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Razorpay events. Works in every payment mode, so refunds of older orders are still recorded after a switch. */
export async function POST(req: Request) {
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return Response.json({ error: 'Razorpay is not set up on this server.' }, { status: 503 });
  }
  return handlePaymentWebhook(req, {
    adapter: getPaymentAdapter('razorpay'),
    admin: createAdminSupabase(),
    notify: (subject, lines) => after(() => alertTeam(subject, lines)),
  });
}
