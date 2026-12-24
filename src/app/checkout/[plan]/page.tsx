import type { Metadata } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { notFound, redirect } from 'next/navigation';
import CheckoutClient from '@/components/CheckoutClient';
import { brand, planMap, type PlanSlug } from '@/config/brand';
import { checkoutFor, getActivePaymentMode, getPaymentAdapter } from '@/lib/payments/adapter';
import { getRemainingWeeklySlots } from '@/lib/payments/fulfillment';
import { RAZORPAY, RAZORPAY_TEST, saveProviderOrder } from '@/lib/payments/razorpay';
import type { CreateCheckoutSessionResult } from '@/lib/payments/types';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';
import type { OrderRow } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

/** The team can try an order before the shop opens. Customers can read this value but never change it. */
async function isTeam(supabase: SupabaseClient | null, userId?: string): Promise<boolean> {
  if (!supabase || !userId) return false;
  const { data } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  return data?.role === 'admin';
}

/** Finds the customer's own unpaid order so they can finish paying after leaving the page. */
async function loadUnpaidOrder(
  orderId: string,
  planSlug: PlanSlug,
): Promise<{ orderId: string; checkout: CreateCheckoutSessionResult } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const supabase = await createServerSupabase();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/checkout/${planSlug}?order=${orderId}`)}`);

  const { data } = await supabase.from('orders').select('*').eq('id', orderId).eq('user_id', user.id).maybeSingle();
  const order = data as OrderRow | null;
  if (!order) return null;
  if (order.status !== 'created') redirect('/dashboard');
  if (order.plan_slug !== planSlug) return null;

  const { data: planRow } = await supabase.from('plans').select('checkout_url').eq('slug', planSlug).maybeSingle();
  const hostedCheckoutUrl = planRow?.checkout_url ?? planMap[planSlug].checkoutUrl ?? null;
  const open = checkoutFor(user.email, hostedCheckoutUrl, await isTeam(supabase, user.id));
  if (!open) return null;
  const test = open === 'test';
  const provider = test ? RAZORPAY_TEST : RAZORPAY;

  // An order started by UPI is finished by UPI, because that money may already be on its way
  const byUpi = order.payment_provider === 'upi_verified' && Boolean(brand.upiId);
  const adapter = getPaymentAdapter(byUpi ? 'upi_verified' : getActivePaymentMode(test));
  // An order started with a payment service that is off now cannot be paid. The customer places a new one.
  if (adapter.mode === 'upi_verified' && !byUpi) return null;
  const session = (providerOrderId?: string | null) =>
    adapter.createCheckoutSession({
      orderId: order.id,
      planSlug,
      planName: planMap[planSlug].name,
      amountInr: order.amount_inr,
      currency: 'INR',
      userId: user.id,
      userEmail: user.email || '',
      userName: order.intake_data?.full_name,
      userWhatsapp: order.intake_data?.whatsapp_number,
      hostedCheckoutUrl,
      returnUrl: `${brand.url.replace(/\/$/, '')}/dashboard?order=${order.id}`,
      providerOrderId,
      test,
    });

  if (adapter.mode !== 'razorpay') return { orderId: order.id, checkout: await session() };

  // Reuse the stored Razorpay order. A second one could be paid twice.
  if (order.payment_provider === provider && order.provider_order_id) {
    return { orderId: order.id, checkout: await session(order.provider_order_id) };
  }
  const admin = createAdminSupabase();
  if (!admin) return null;
  try {
    const checkout = await session();
    if (await saveProviderOrder(admin, order.id, checkout.providerOrderId as string, provider)) return { orderId: order.id, checkout };
    // Another tab stored one first, so use that
    const { data: now } = await admin.from('orders').select('provider_order_id, status').eq('id', order.id).maybeSingle();
    if (now?.status !== 'created' || !now.provider_order_id) return null;
    return { orderId: order.id, checkout: await session(now.provider_order_id) };
  } catch {
    return null;
  }
}

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ plan: string }>;
  searchParams: Promise<{ order?: string | string[] }>;
}) {
  const { plan: slug } = await params;
  const { order: orderParam } = await searchParams;

  if (slug === 'free_audit') {
    redirect('/resume-check');
  }

  if (!Object.hasOwn(planMap, slug)) {
    notFound();
  }

  const plan = planMap[slug as PlanSlug];
  const slots = await getRemainingWeeklySlots();
  const resume = typeof orderParam === 'string' ? await loadUnpaidOrder(orderParam, plan.slug) : null;
  const supabase = await createServerSupabase();
  const { data: planRow } = supabase
    ? await supabase.from('plans').select('checkout_url').eq('slug', plan.slug).maybeSingle()
    : { data: null };
  // Without the server key an order cannot be saved, so the page stays closed
  const { data: auth } = supabase ? await supabase.auth.getUser() : { data: null };
  const team = await isTeam(supabase, auth?.user?.id);
  const paymentsOpen = checkoutFor(auth?.user?.email, planRow?.checkout_url ?? plan.checkoutUrl, team) !== null;

  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 14, maxWidth: '20ch' }}>
          {plan.name}
        </h1>
        <p className="lead" style={{ marginBottom: 40 }}>
          {plan.tagline}
        </p>
        <CheckoutClient
          plan={plan}
          remainingSlots={slots.remaining}
          slotCap={slots.cap}
          paymentsOpen={paymentsOpen}
          resume={resume}
        />
      </div>
    </div>
  );
}
