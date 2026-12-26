import { after, NextResponse } from 'next/server';
import { planMap, formatInr, type PlanSlug } from '@/config/brand';
import { alertTeam } from '@/lib/alerts';
import { emailCustomer, receivedEmail } from '@/lib/customer-mail';
import { cleanReference, submitReference } from '@/lib/payments/orders';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

interface SubmitProofBody {
  order_id?: string;
  payment_reference?: string;
  payment_proof_path?: string;
}

export async function POST(req: Request) {
  try {
    // Who is asking comes first, so nothing a stranger sends is read
    const supabase = await createServerSupabase();
    const admin = createAdminSupabase();
    if (!supabase || !admin) {
      return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as SubmitProofBody;
    const orderId = String(body.order_id || '').trim();
    const reference = cleanReference(body.payment_reference);
    const proofPath = String(body.payment_proof_path || '').trim() || null;

    // The reference is the only thing that can be matched against the bank
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !reference) {
      return NextResponse.json(
        { error: 'Enter the 12-digit reference (UTR) from your UPI app. It is in the details of the payment.' },
        { status: 400 },
      );
    }
    if (proofPath && (!proofPath.startsWith(`${user.id}/payment_proofs/`) || proofPath.includes('..'))) {
      return NextResponse.json({ error: 'Please upload your screenshot again.' }, { status: 400 });
    }

    const res = await submitReference(admin, { userId: user.id, orderId, reference, proofPath });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

    if (res.fresh) {
      const { order } = res;
      const plan = planMap[order.plan_slug as PlanSlug]?.name ?? 'your order';
      const amount = formatInr(order.amount_inr);
      after(() =>
        Promise.all([
          alertTeam(`Payment to check: ${amount} for ${plan}`, [
            `Order: ${order.id.slice(0, 8)}`,
            `Customer: ${user.email || user.id}`,
            `UTR: ${reference}`,
            `Screenshot: ${order.payment_proof_path ? 'yes' : 'no'}`,
            'Match it against your bank or UPI app, then approve it in /admin.',
          ]),
          emailCustomer(user.email, ...receivedEmail(order.id, plan, amount, reference)),
        ]),
      );
    }
    return NextResponse.json({ ok: true, order: res.order });
  } catch (err) {
    logError('submit-proof', 'failed', err);
    return NextResponse.json({ error: 'Your details were not saved. Please try again in a minute. Do not pay again.' }, { status: 500 });
  }
}
