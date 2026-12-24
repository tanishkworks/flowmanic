import { after, NextResponse } from 'next/server';
import { alertTeam } from '@/lib/alerts';
import { markOrderPaidAndCreateFulfillment } from '@/lib/payments/fulfillment';
import { confirmRazorpayPayment, isRazorpayConfigured } from '@/lib/payments/razorpay';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Called by the checkout page after Razorpay reports success. The webhook covers customers who close the page. */
export async function POST(req: Request) {
  const supabase = await createServerSupabase();
  const admin = createAdminSupabase();
  if (!supabase || !admin || !(isRazorpayConfigured() || isRazorpayConfigured(true))) {
    return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });

  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const result = await confirmRazorpayPayment(
    {
      userId: user.id,
      orderId: text(body.order_id),
      paymentId: text(body.razorpay_payment_id),
      signature: text(body.razorpay_signature),
    },
    { admin, fulfil: (params) => markOrderPaidAndCreateFulfillment(params, { admin }) },
  );

  if (result.newlyPaid) {
    const { amountInr } = result.newlyPaid;
    after(() => alertTeam(`Order paid: ₹${amountInr}`, [`Order: ${text(body.order_id)}`, 'Open /admin to follow the work.']));
  }
  return NextResponse.json(result.body, { status: result.httpStatus });
}
