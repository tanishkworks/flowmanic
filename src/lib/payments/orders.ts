import type { SupabaseClient } from '@supabase/supabase-js';
import { brand } from '@/config/brand';
import { isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, IntakeData, OrderRow, PlanSlug } from '@/lib/supabase/types';

const REWRITE_PLANS: PlanSlug[] = ['resume_remake', 'interview_bundle'];
const HOLDS_REFERENCE = ['pending_verification', 'paid', 'refunded'];

type Read = { data: unknown; error: { message: string } | null };
function must<T>({ data, error }: Read): T[] {
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** A UTR as digits only, or null when it cannot be one. Bank apps print it with spaces. */
export function cleanReference(raw: unknown): string | null {
  const digits = typeof raw === 'string' ? raw.replace(/\s/g, '') : '';
  return /^\d{12}$/.test(digits) ? digits : null;
}

/** One bank transfer pays for one order, so a reference that another order holds cannot be used again. */
export async function referenceTaken(admin: SupabaseClient, reference: string, orderId: string): Promise<boolean> {
  return must(await admin.from('orders').select('id').eq('payment_reference', reference).neq('id', orderId).in('status', HOLDS_REFERENCE)).length > 0;
}

/** Rewrites that are promised but not delivered: payments waiting for a check, and paid work that is not finished. */
export async function openRewrites(admin: SupabaseClient): Promise<number> {
  const [waiting, work] = await Promise.all([
    admin.from('orders').select('id,payment_provider').eq('status', 'pending_verification').in('plan_slug', REWRITE_PLANS),
    admin.from('service_fulfillments').select('order_id').neq('status', 'completed').in('service_type', REWRITE_PLANS).not('order_id', 'is', null),
  ]);
  type Row = Pick<OrderRow, 'id' | 'payment_provider'>;
  const ids = must<{ order_id: string }>(work).map((w) => w.order_id);
  const paid = ids.length ? must<Row>(await admin.from('orders').select('id,payment_provider').in('id', ids).eq('status', 'paid')) : [];
  return [...must<Row>(waiting), ...paid].filter((o) => !isTrialOrder(o)).length;
}

/** True when no more rewrites can be promised in time. A failed read does not close the shop. */
export async function rewritesFull(admin: SupabaseClient | null, plan: PlanSlug): Promise<boolean> {
  if (!admin || !REWRITE_PLANS.includes(plan)) return false;
  try {
    return (await openRewrites(admin)) >= brand.openRewriteCap;
  } catch (e) {
    console.error('[orders] open rewrites not counted:', e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * Uses of a discount code, counting orders that carry it but are not paid yet.
 * An order nobody finished stops counting after a day, so it cannot use up a code for good.
 */
export async function couponUses(admin: SupabaseClient, code: string, usedCount: number, now = Date.now()): Promise<number> {
  const open = must<Pick<OrderRow, 'status' | 'created_at'>>(
    await admin.from('orders').select('status,created_at').eq('coupon_code', code).in('status', ['created', 'pending_verification']),
  );
  return usedCount + open.filter((o) => o.status === 'pending_verification' || Date.parse(o.created_at) > now - 86_400_000).length;
}

export type SubmitResult =
  | { ok: true; /** False when the same details had already arrived. */ fresh: boolean; order: Pick<OrderRow, 'id' | 'plan_slug' | 'amount_inr' | 'payment_reference' | 'payment_proof_path'> }
  | { ok: false; status: number; error: string };

/** Saves the reference a customer typed. Also takes a corrected one after the first was rejected. */
export async function submitReference(admin: SupabaseClient, ask: { userId: string; orderId: string; reference: string; proofPath: string | null }): Promise<SubmitResult> {
  const columns = 'id,plan_slug,amount_inr,payment_reference,payment_proof_path,status';
  const { data: mine, error } = await admin.from('orders').select(columns).eq('id', ask.orderId).eq('user_id', ask.userId).maybeSingle();
  if (error) throw new Error(error.message);
  // The first try may have arrived although the phone lost its connection
  if (mine && ['pending_verification', 'paid'].includes(mine.status) && mine.payment_reference === ask.reference) return { ok: true, fresh: false, order: mine };

  const waiting = must(await admin.from('orders').select('id').eq('user_id', ask.userId).eq('status', 'pending_verification'));
  if (waiting.length >= 2) return { ok: false, status: 429, error: 'We are still checking your earlier payments. Please wait for those first.' };
  if (await referenceTaken(admin, ask.reference, ask.orderId)) {
    return { ok: false, status: 409, error: 'This reference was already used for another order. Check the 12 digits, or email us.' };
  }

  const changed = must<Extract<SubmitResult, { ok: true }>['order']>(
    await admin
      .from('orders')
      .update({ payment_reference: ask.reference, status: 'pending_verification', ...(ask.proofPath ? { payment_proof_path: ask.proofPath } : {}) })
      .eq('id', ask.orderId)
      .eq('user_id', ask.userId)
      .in('status', ['created', 'failed'])
      // Razorpay confirms its own payments, so a typed reference must not stand in for one
      .not('payment_provider', 'like', 'razorpay%')
      .select(columns),
  );
  if (!changed.length) return { ok: false, status: 400, error: 'This order cannot take a payment reference. Open your dashboard to see where it stands, or email us.' };
  return { ok: true, fresh: true, order: changed[0] };
}

/**
 * Puts a resume uploaded in the dashboard on the customer's unfinished rewrites, so the desk sees it.
 * The 48 hours of an order without a resume start here. Returns the paid orders it reached.
 */
export async function attachResume(admin: SupabaseClient, userId: string, path: string, now = new Date()): Promise<{ orderId: string; first: boolean }[]> {
  const add = (intake: IntakeData | null): IntakeData => ({
    ...(intake ?? {}),
    resume_path: path,
    ...(intake?.resume_path ? {} : { resume_received_at: now.toISOString() }),
  });
  type Work = Pick<FulfillmentRow, 'id' | 'order_id' | 'intake_data' | 'delivered_resume_path'>;
  const orders = must<Pick<OrderRow, 'id' | 'status' | 'intake_data'>>(
    await admin.from('orders').select('id,status,intake_data').eq('user_id', userId).in('plan_slug', REWRITE_PLANS).in('status', ['created', 'pending_verification', 'failed', 'paid']),
  );
  const work = must<Work>(
    await admin.from('service_fulfillments').select('id,order_id,intake_data,delivered_resume_path').eq('user_id', userId).in('service_type', REWRITE_PLANS).neq('status', 'completed'),
  );
  const reached: { orderId: string; first: boolean }[] = [];
  for (const o of orders) {
    const job = work.find((w) => w.order_id === o.id);
    // Delivered or finished work keeps the resume it was made from
    if (o.status === 'paid' && (!job || job.delivered_resume_path)) continue;
    const before = job ? job.intake_data : o.intake_data;
    if (before?.resume_path === path) continue;
    must(await admin.from('orders').update({ intake_data: add(o.intake_data) }).eq('id', o.id).select('id'));
    if (job) {
      must(await admin.from('service_fulfillments').update({ intake_data: add(job.intake_data) }).eq('id', job.id).select('id'));
      reached.push({ orderId: o.id, first: !before?.resume_path });
    }
  }
  return reached;
}
