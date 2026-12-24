import { after, NextResponse } from 'next/server';
import { planMap, formatInr, type PlanSlug } from '@/config/brand';
import { alertTeam } from '@/lib/alerts';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

interface SubmitProofBody {
  order_id?: string;
  payment_reference?: string;
  payment_proof_path?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as SubmitProofBody;
    const orderId = String(body.order_id || '').trim();
    const paymentRef = String(body.payment_reference || '').replace(/\s/g, '');
    const proofPath = String(body.payment_proof_path || '').trim() || null;

    // Bank apps print the UTR with spaces, and it is the only thing that can be matched against the bank
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !/^\d{12}$/.test(paymentRef)) {
      return NextResponse.json(
        { error: 'Enter the 12-digit reference (UTR) from your UPI app. It is in the details of the payment.' },
        { status: 400 },
      );
    }

    const supabase = await createServerSupabase();
    const admin = createAdminSupabase();
    if (!supabase || !admin) {
      return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }
    if (proofPath && !proofPath.startsWith(`${user.id}/payment_proofs/`)) {
      return NextResponse.json({ error: 'Please upload your screenshot again.' }, { status: 400 });
    }

    const { count: waiting } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'pending_verification');
    if ((waiting ?? 0) >= 2) {
      return NextResponse.json({ error: 'We are still checking your earlier payments. Please wait for those first.' }, { status: 429 });
    }

    // One bank transfer pays for one order
    const { count: used } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('payment_reference', paymentRef)
      .in('status', ['pending_verification', 'paid', 'refunded']);
    if (used) {
      return NextResponse.json({ error: 'This reference was already used for another order. Check the 12 digits, or email us.' }, { status: 409 });
    }

    // Customers can only move their OWN 'created' order to 'pending_verification'
    const { data, error } = await admin
      .from('orders')
      .update({
        payment_reference: paymentRef,
        payment_proof_path: proofPath,
        status: 'pending_verification',
      })
      .eq('id', orderId)
      .eq('user_id', user.id)
      .eq('status', 'created')
      // Razorpay confirms its own payments, so a typed reference must not stand in for one
      .not('payment_provider', 'like', 'razorpay%')
      .select('id, status, plan_slug, amount_inr, payment_reference, payment_proof_path')
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: 'Order not found or already submitted for verification.' }, { status: 400 });
    }

    after(() =>
      alertTeam(`Payment to check: ${formatInr(data.amount_inr)} for ${planMap[data.plan_slug as PlanSlug]?.name}`, [
        `Order: ${data.id.slice(0, 8)}`,
        `Customer: ${user.email || user.id}`,
        `UTR: ${data.payment_reference || 'not given'}`,
        `Screenshot: ${data.payment_proof_path ? 'yes' : 'no'}`,
        'Match it against your bank or UPI app, then approve it in /admin.',
      ]),
    );
    return NextResponse.json({ ok: true, order: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error submitting proof.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
