import { NextResponse } from 'next/server';
import { brand, isPlanOpen, LAUNCH, planMap } from '@/config/brand';
import { isCustomerFile } from '@/lib/admin/rewrites';
import { checkoutFor, getActivePaymentMode, getPaymentAdapter } from '@/lib/payments/adapter';
import { getRemainingWeeklySlots } from '@/lib/payments/fulfillment';
import { launchPrice } from '@/lib/payments/launch';
import { couponUses, orderIdFor, placedOrder, placeOrder, rewritesFull } from '@/lib/payments/orders';
import { RAZORPAY_TEST, saveProviderOrder } from '@/lib/payments/razorpay';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';
import type { IntakeData, PlanSlug } from '@/lib/supabase/types';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

const INTAKE_FIELDS = [
  'full_name', 'email', 'whatsapp_number', 'target_role', 'experience_level', 'preferred_locations',
  'expected_ctc', 'linkedin_url', 'naukri_profile_url', 'notes', 'resume_path',
] as const satisfies readonly (keyof IntakeData)[];

interface CreateOrderBody {
  plan_slug?: string;
  coupon_code?: string;
  /** Made by the browser, one for each time the checkout page is opened. */
  request_key?: string;
  intake_data?: IntakeData;
}

export async function POST(req: Request) {
  try {
    // Who is asking comes first, so nothing a stranger sends is read
    const supabase = await createServerSupabase();
    if (!supabase) {
      return NextResponse.json(
        { error: 'Checkout is not open yet. Please check back soon.' },
        { status: 503 },
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Please sign in to place an order.' }, { status: 401 });
    }

    const body = ((await req.json().catch(() => null)) ?? {}) as CreateOrderBody;
    const planSlug = String(body.plan_slug || '') as PlanSlug;

    if (!planSlug || planSlug === 'free_audit' || !Object.hasOwn(planMap, planSlug)) {
      return NextResponse.json({ error: 'Invalid paid plan selected.' }, { status: 400 });
    }

    if (!isPlanOpen(planMap[planSlug])) {
      return NextResponse.json({ error: 'This plan is not on sale. The prices are on our home page.' }, { status: 409 });
    }

    // Authoritative price lookup from Supabase `plans` table (NEVER trust price from client)
    const admin = createAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
    }

    // Only text is stored, and only so much of it, whatever the browser sends
    const intakeData = Object.fromEntries(
      INTAKE_FIELDS.flatMap((k) => {
        const v = (body.intake_data as Record<string, unknown> | undefined)?.[k];
        return typeof v === 'string' ? [[k, v.trim().slice(0, 2000)]] : [];
      }),
    ) as IntakeData;

    // The same form sent again gets the order it already made, before any limit below can refuse it
    const rawCoupon = (typeof body.coupon_code === 'string' ? body.coupon_code : '').trim().toUpperCase();
    const orderId = orderIdFor(user.id, body.request_key, [planSlug, rawCoupon, intakeData]);
    const placed = orderId && (await placedOrder(admin, user.id, orderId));
    if (placed) return NextResponse.json({ order: placed, again: true });

    // Unpaid orders cost nothing to make, so a script could fill the team's list
    const { count: recent } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('status', ['created', 'pending_verification'])
      .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
    if ((recent ?? 0) >= 5) {
      return NextResponse.json({ error: 'You already have unpaid orders. Open your dashboard to finish one of them.' }, { status: 429 });
    }

    const { data: planRow } = await admin
      .from('plans')
      .select('slug, name, price_inr, checkout_url, is_active')
      .eq('slug', planSlug)
      .maybeSingle();

    const fallbackPlan = planMap[planSlug];
    if (planRow && !planRow.is_active) {
      return NextResponse.json({ error: 'This plan is currently unavailable.' }, { status: 400 });
    }

    // The main plan costs what the number of paid orders says, whatever the row holds
    const launch = planSlug === LAUNCH.plan ? await launchPrice(admin) : undefined;
    if (launch === null) {
      return NextResponse.json({ error: 'We could not work out the price just now. No order was made. Please try again in a minute.' }, { status: 503 });
    }
    let authoritativeAmount = launch?.price ?? planRow?.price_inr ?? fallbackPlan.priceInr;
    const planName = launch ? fallbackPlan.name : (planRow?.name ?? fallbackPlan.name);
    const hostedCheckoutUrl = planRow?.checkout_url ?? fallbackPlan.checkoutUrl ?? null;

    const open = checkoutFor(user.email, hostedCheckoutUrl);
    if (!open) {
      return NextResponse.json({ error: 'Payments are not open yet. Please check back soon.' }, { status: 503 });
    }

    if (fallbackPlan.applicationsTarget > 0 && (await getRemainingWeeklySlots()).remaining <= 0) {
      return NextResponse.json(
        { error: 'All application slots for this week are taken. New slots open as the week moves on.' },
        { status: 409 },
      );
    }

    if (await rewritesFull(admin, planSlug)) {
      return NextResponse.json({ error: 'We are full right now, so we cannot promise your rewrite on time. Please try again in a day or two. You have not paid anything.' }, { status: 409 });
    }

    // Optional DB-backed coupon validation
    let appliedCoupon: string | null = null;
    if (rawCoupon) {
      const { data: coupon } = await admin
        .from('coupons')
        .select('*')
        .eq('code', rawCoupon)
        .eq('is_active', true)
        .maybeSingle();

      if (coupon) {
        const notExpired = !coupon.expires_at || new Date(coupon.expires_at).getTime() > Date.now();
        const withinUses = coupon.max_uses == null || (await couponUses(admin, rawCoupon, coupon.used_count)) < coupon.max_uses;
        const meetsMin = authoritativeAmount >= (coupon.min_order_inr || 0);

        if (notExpired && withinUses && meetsMin) {
          let discount = coupon.discount_inr || 0;
          if (coupon.discount_percent) {
            discount = Math.max(discount, Math.round((authoritativeAmount * coupon.discount_percent) / 100));
          }
          authoritativeAmount = Math.max(1, authoritativeAmount - discount);
          appliedCoupon = rawCoupon;
        } else {
          return NextResponse.json({ error: 'This coupon code has expired or is already used. If you started an order with it, finish that one from your dashboard.' }, { status: 400 });
        }
      } else {
        return NextResponse.json({ error: 'Coupon code not found.' }, { status: 400 });
      }
    }

    const adapter = getPaymentAdapter(getActivePaymentMode(open === 'test'));
    // Files are named by the browser, so only accept one from this customer's own folder
    const resumePath = intakeData.resume_path || '';
    if (resumePath && (!resumePath.startsWith(`${user.id}/uploads/`) || resumePath.includes('..'))) {
      return NextResponse.json({ error: 'Please upload your resume again.' }, { status: 400 });
    }

    // A resume saved in the dashboard earlier counts too
    if (!resumePath) {
      const { data: saved } = await admin.from('profiles').select('current_resume_path').eq('id', user.id).maybeSingle();
      if (isCustomerFile(user.id, saved?.current_resume_path)) intakeData.resume_path = saved.current_resume_path;
    }

    // Ensure profile row exists before creating order FK
    {
      await admin.from('profiles').upsert(
        {
          id: user.id,
          email: user.email || '',
          ...(intakeData.whatsapp_number ? { whatsapp_number: intakeData.whatsapp_number } : {}),
          ...(intakeData.full_name ? { full_name: intakeData.full_name } : {}),
        },
        { onConflict: 'id' },
      );
    }

    const { order, again } = await placeOrder(admin, {
      ...(orderId ? { id: orderId } : {}),
      user_id: user.id,
      plan_slug: planSlug,
      amount_inr: authoritativeAmount,
      currency: 'INR',
      coupon_code: appliedCoupon,
      payment_provider: open === 'test' ? RAZORPAY_TEST : adapter.providerName,
      intake_data: intakeData,
      status: 'created',
    });
    if (again) return NextResponse.json({ order, again });

    const returnUrl = `${brand.url.replace(/\/$/, '')}/dashboard?order=${order.id}`;

    const session = await adapter.createCheckoutSession({
      orderId: order.id,
      planSlug,
      planName,
      amountInr: authoritativeAmount,
      currency: 'INR',
      userId: user.id,
      userEmail: user.email || '',
      userName: intakeData.full_name,
      userWhatsapp: intakeData.whatsapp_number,
      hostedCheckoutUrl,
      intakeData,
      returnUrl,
      test: open === 'test',
    });

    if (session.mode === 'razorpay' && session.providerOrderId) {
      // The payment is checked against this stored id later, so without it nobody may pay
      if (!(await saveProviderOrder(admin, order.id, session.providerOrderId, session.provider))) {
        throw new Error('the payment id was not saved');
      }
    } else if (session.providerOrderId) {
      await admin.from('orders').update({ provider_order_id: session.providerOrderId }).eq('id', order.id);
    }

    return NextResponse.json({
      order,
      checkout: session,
    });
  } catch (err) {
    // The reason can name tables and settings, so it goes to our log and not to the browser
    logError('orders', 'not created', err);
    return NextResponse.json({ error: 'We could not start the payment. No money was taken. Please try again in a minute.' }, { status: 500 });
  }
}
