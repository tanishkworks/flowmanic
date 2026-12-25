import { track } from '@vercel/analytics/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brand, formatInr, planMap } from '@/config/brand';
import { emailCustomer, paidEmail } from '@/lib/customer-mail';
import { createAdminSupabase } from '@/lib/supabase/server';
import type { OrderRow, PlanSlug } from '@/lib/supabase/types';

/**
 * Idempotently marks an order as 'paid' and creates its matching service_fulfillments row
 * if one does not already exist. Must ONLY be called from a verified server route / webhook
 * or an authenticated admin action using the Supabase Service Role key.
 */
export async function markOrderPaidAndCreateFulfillment(
  params: {
    orderId: string;
    providerPaymentId?: string;
    rawWebhookPayload?: Record<string, unknown>;
  },
  deps: { admin?: SupabaseClient; ensureCampaign?: (fulfillmentId: string) => Promise<unknown> } = {},
): Promise<{ ok: boolean; order?: OrderRow; error?: string; /** Set only when this call confirmed the payment. */ emailed?: boolean }> {
  const admin = deps.admin ?? createAdminSupabase();
  if (!admin) {
    return { ok: false, error: 'Supabase service role is not configured on this server.' };
  }

  const { data: existingOrder, error: fetchErr } = await admin
    .from('orders')
    .select('*')
    .eq('id', params.orderId)
    .single();

  if (fetchErr || !existingOrder) {
    return { ok: false, error: 'Order not found.' };
  }

  const order = existingOrder as OrderRow;

  // A late or repeated "paid" message must not bring a refunded order back
  if (order.status === 'refunded') return { ok: false, error: 'This order was refunded.' };

  let emailed: boolean | undefined;
  // Idempotent update to 'paid'. The status check in the update means only one caller ever wins.
  if (order.status !== 'paid') {
    const { data: changed, error: updateErr } = await admin
      .from('orders')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
        ...(params.providerPaymentId ? { provider_payment_id: params.providerPaymentId } : {}),
        ...(params.rawWebhookPayload ? { raw_webhook_payload: params.rawWebhookPayload } : {}),
      })
      .eq('id', order.id)
      .in('status', ['created', 'pending_verification', 'failed'])
      .select('id');

    if (updateErr) {
      return { ok: false, error: updateErr.message };
    }
    if (changed?.length && order.coupon_code) {
      const { error: couponErr } = await admin.rpc('redeem_coupon', { p_code: order.coupon_code });
      if (couponErr) console.error('[coupons] use not counted:', couponErr.message);
    }
    if (!changed?.length) {
      // Someone else changed it first. Carry on only if they marked it paid.
      const { data: now } = await admin.from('orders').select('status').eq('id', order.id).maybeSingle();
      if (now?.status !== 'paid') return { ok: false, error: 'The order changed while it was being confirmed.' };
    } else {
      const { data: customer } = await admin.from('profiles').select('email').eq('id', order.user_id).maybeSingle();
      const [subject, lines] = paidEmail(order.id, planMap[order.plan_slug as PlanSlug]?.name ?? 'your order', formatInr(order.amount_inr), Boolean(order.intake_data?.resume_path));
      emailed = await emailCustomer(customer?.email, subject, lines);
      // Counts sales. Only the plan name goes out, nothing about the customer.
      if (order.payment_provider !== 'razorpay_test') await track('order_paid', { plan: String(order.plan_slug) }).catch(() => undefined);
    }
  }

  // Ensure a fulfillment row exists (idempotent check by order_id)
  const { data: existingFulfillment } = await admin
    .from('service_fulfillments')
    .select('id')
    .eq('order_id', order.id)
    .maybeSingle();

  const applicationsTarget = planMap[order.plan_slug as PlanSlug]?.applicationsTarget ?? 0;
  let fulfillmentId = existingFulfillment?.id as string | undefined;

  if (!fulfillmentId) {
    const { data: created, error: insErr } = await admin
      .from('service_fulfillments')
      .insert({
        user_id: order.user_id,
        order_id: order.id,
        service_type: order.plan_slug,
        intake_data: order.intake_data || {},
        status: 'submitted',
        applications_target: applicationsTarget,
        applications_completed: 0,
      })
      .select('id')
      .maybeSingle();

    // 23505 = another request already created it
    if (insErr && insErr.code !== '23505') {
      return { ok: false, error: insErr.message };
    }
    fulfillmentId = created?.id;
    if (!fulfillmentId) {
      const { data: other } = await admin.from('service_fulfillments').select('id').eq('order_id', order.id).maybeSingle();
      fulfillmentId = other?.id;
    }
  }

  // The payment stands even if this fails. The dashboard creates a missing campaign when it loads.
  if (applicationsTarget > 0 && fulfillmentId) {
    try {
      // Loaded only here, so trouble in the apply code can never stop a payment from being recorded
      const ensure = deps.ensureCampaign ?? (await import('@/lib/apply/campaign')).ensureCampaign;
      await ensure(fulfillmentId);
    } catch (err) {
      console.error('[campaign] not created for a paid order:', err instanceof Error ? err.message : 'unknown error');
    }
  }

  const { data: updatedOrder } = await admin.from('orders').select('*').eq('id', order.id).single();
  return { ok: true, order: (updatedOrder as OrderRow) || order, emailed };
}

/** Marks an order refunded and stops its applications. Safe to repeat: a retry finishes whatever is left. */
export async function markOrderRefunded(
  admin: SupabaseClient,
  orderId: string,
  rawWebhookPayload: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await admin
    .from('orders')
    .update({ status: 'refunded', raw_webhook_payload: rawWebhookPayload })
    .eq('id', orderId);
  if (error) return { ok: false, error: error.message };

  const { data: work, error: workErr } = await admin.from('service_fulfillments').select('id').eq('order_id', orderId);
  if (workErr) return { ok: false, error: workErr.message };
  if (!work?.length) return { ok: true };

  const { error: stopErr } = await admin
    .from('campaigns')
    .update({ status: 'stopped', stop_reason: 'This order was refunded.' })
    .in('fulfillment_id', work.map((w) => w.id))
    .neq('status', 'stopped');
  return stopErr ? { ok: false, error: stopErr.message } : { ok: true };
}

/**
 * Weekly auto-apply slots left, counting orders that are paid or waiting for a payment check.
 * Shows the full cap when Supabase is not connected, because nothing can be sold then.
 */
export async function getRemainingWeeklySlots(): Promise<{ cap: number; used: number; remaining: number }> {
  const cap = brand.weeklySlotCap;
  const admin = createAdminSupabase();
  if (!admin) {
    return { cap, used: 0, remaining: cap };
  }

  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { count, error } = await admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('plan_slug', ['auto_apply_400', 'interview_bundle'])
      .in('status', ['pending_verification', 'paid'])
      .gte('created_at', weekAgo);

    if (error) console.error('[slots] count failed:', error.message);
    const used = count ?? 0;
    return { cap, used, remaining: Math.max(0, cap - used) };
  } catch {
    return { cap, used: 0, remaining: cap };
  }
}
