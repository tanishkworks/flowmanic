import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brand, LAUNCH } from '@/config/brand';
import { loadDesk } from '@/lib/apply/desk';
import { isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, IntakeData, OrderRow, PlanSlug } from '@/lib/supabase/types';
import { logError } from '@/lib/log';

const REWRITE_PLANS: PlanSlug[] = ['resume_remake', 'interview_bundle'];
/** Times a customer may send a reference for one order. After that a person has to look at it. */
const MAX_TRIES = 4;
const DAY = 86_400_000;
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
export async function referenceTaken(admin: SupabaseClient, reference: string, orderId: string, holds = HOLDS_REFERENCE): Promise<boolean> {
  return must(await admin.from('orders').select('id').eq('payment_reference', reference).neq('id', orderId).in('status', holds)).length > 0;
}

/**
 * The order id for one filled-in checkout form. Pressing the button twice, or again after a lost connection, gives the same id,
 * and the database keeps ids unique, so there is never a second order to pay for. A changed form gives a new id.
 * Null when the browser sent no key.
 */
export function orderIdFor(userId: string, key: unknown, form: unknown): string | null {
  if (typeof key !== 'string' || !/^[\w-]{16,64}$/.test(key)) return null;
  const h = createHash('sha256').update(JSON.stringify([userId, key, form])).digest('hex');
  // Shaped like the random ids the database makes
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Saves a new order. `again` is true when the same form had already made it. */
export async function placeOrder(admin: SupabaseClient, order: Partial<OrderRow> & { user_id: string }): Promise<{ order: OrderRow; again: boolean }> {
  const { data, error } = await admin.from('orders').insert(order).select('*').single();
  if (data) return { order: data as OrderRow, again: false };
  // 23505: the other press of the button was faster
  const mine = error?.code === '23505' && order.id ? await placedOrder(admin, order.user_id, order.id) : null;
  if (!mine) throw new Error(error?.message || 'no order came back');
  return { order: mine, again: true };
}

export async function placedOrder(admin: SupabaseClient, userId: string, id: string): Promise<OrderRow | null> {
  return must<OrderRow>(await admin.from('orders').select('*').eq('id', id).eq('user_id', userId))[0] ?? null;
}

/**
 * Rewrites that are promised but not delivered: paid work that is not finished, and payments waiting for a check.
 * Waiting payments count once per customer, so one account with made-up references cannot fill the shop alone.
 */
export async function openRewrites(admin: SupabaseClient): Promise<number> {
  const [waiting, work] = await Promise.all([
    admin.from('orders').select('id,user_id,payment_provider').eq('status', 'pending_verification').in('plan_slug', REWRITE_PLANS),
    admin.from('service_fulfillments').select('order_id').neq('status', 'completed').in('service_type', REWRITE_PLANS).not('order_id', 'is', null),
  ]);
  type Row = Pick<OrderRow, 'id' | 'payment_provider'>;
  const ids = must<{ order_id: string }>(work).map((w) => w.order_id);
  const paid = ids.length ? must<Row>(await admin.from('orders').select('id,payment_provider').in('id', ids).eq('status', 'paid')) : [];
  const real = (o: Row) => !isTrialOrder(o);
  return paid.filter(real).length + new Set(must<Row & { user_id: string }>(waiting).filter(real).map((o) => o.user_id)).size;
}

/** True when no more work can be promised in time. Customers whose jobs wait for us to apply count too. A failed read does not close the shop. */
export async function rewritesFull(admin: SupabaseClient | null, plan: PlanSlug): Promise<boolean> {
  if (!admin || !REWRITE_PLANS.includes(plan)) return false;
  try {
    const [rewrites, desk] = await Promise.all([openRewrites(admin), plan === LAUNCH.plan ? loadDesk(admin) : []]);
    return rewrites + desk.filter((c) => c.jobs.length).length >= brand.openRewriteCap;
  } catch (e) {
    logError('orders', 'open rewrites not counted', e);
    return false;
  }
}

/**
 * Uses of a discount code, counting orders that carry it but are not paid yet.
 * An order nobody finished stops counting after a day, and its lower price can no longer be paid then (offerEnded).
 * A rejected payment keeps counting, because the customer can still correct it.
 */
export async function couponUses(admin: SupabaseClient, code: string, usedCount: number, now = Date.now()): Promise<number> {
  const open = must<Pick<OrderRow, 'status' | 'created_at'>>(
    await admin.from('orders').select('status,created_at').eq('coupon_code', code).in('status', ['created', 'pending_verification', 'failed']),
  );
  return usedCount + open.filter((o) => o.status !== 'created' || !offerEnded({ ...o, coupon_code: code }, now)).length;
}

/** An unpaid order with a discount code, or with the price of the first buyers, can be paid for one day. */
export const offerEnded = (o: Pick<OrderRow, 'status' | 'created_at' | 'coupon_code'> & { plan_slug?: string }, now = Date.now()): boolean =>
  o.status === 'created' && (Boolean(o.coupon_code) || o.plan_slug === LAUNCH.plan) && Date.parse(o.created_at) <= now - DAY;

export type SubmitResult =
  | { ok: true; /** False when the same details had already arrived. */ fresh: boolean; order: Pick<OrderRow, 'id' | 'plan_slug' | 'amount_inr' | 'payment_reference' | 'payment_proof_path'> }
  | { ok: false; status: number; error: string };

/** Saves the reference a customer typed. Also takes a corrected one after the first was rejected. */
export async function submitReference(admin: SupabaseClient, ask: { userId: string; orderId: string; reference: string; proofPath: string | null }): Promise<SubmitResult> {
  const columns = 'id,plan_slug,amount_inr,payment_reference,payment_proof_path,status,intake_data';
  const { data: mine, error } = await admin.from('orders').select(columns).eq('id', ask.orderId).eq('user_id', ask.userId).maybeSingle();
  if (error) throw new Error(error.message);
  // The first try may have arrived although the phone lost its connection
  if (mine && ['pending_verification', 'paid'].includes(mine.status) && mine.payment_reference === ask.reference) return { ok: true, fresh: false, order: mine };
  const tries = Number(mine?.intake_data?.reference_tries) || 0;
  if (tries >= MAX_TRIES) return { ok: false, status: 429, error: 'We checked several references for this order and found no payment. Please email us a screenshot of the payment. Do not pay again.' };

  const waiting = must(await admin.from('orders').select('id').eq('user_id', ask.userId).eq('status', 'pending_verification'));
  if (waiting.length >= 2) return { ok: false, status: 429, error: 'We are still checking your earlier payments. Please wait for those first.' };
  if (await referenceTaken(admin, ask.reference, ask.orderId)) {
    return { ok: false, status: 409, error: 'This reference was already used for another order. Check the 12 digits, or email us.' };
  }

  const changed = must<Extract<SubmitResult, { ok: true }>['order']>(
    await admin
      .from('orders')
      .update({ payment_reference: ask.reference, status: 'pending_verification', intake_data: { ...mine?.intake_data, reference_tries: String(tries + 1), reference_sent_at: new Date().toISOString() }, ...(ask.proofPath ? { payment_proof_path: ask.proofPath } : {}) })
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
 * The 48 hours of an order without a resume start here. Returns the paid orders the team should hear about:
 * the first resume always, a newer one at most once an hour.
 */
export async function attachResume(admin: SupabaseClient, userId: string, path: string, now = new Date()): Promise<{ orderId: string; first: boolean }[]> {
  const add = (intake: IntakeData | null, told = false): IntakeData => ({
    ...(intake ?? {}),
    ...(told ? { resume_told_at: now.toISOString() } : {}),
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
  // Paid orders whose work is finished. A paid order without any work still takes the resume, because its work is made from the order.
  const paidIds = orders.filter((o) => o.status === 'paid').map((o) => o.id);
  const made = new Set(paidIds.length ? must<{ order_id: string }>(await admin.from('service_fulfillments').select('order_id').in('order_id', paidIds)).map((w) => w.order_id) : []);
  const reached: { orderId: string; first: boolean }[] = [];
  for (const o of orders) {
    const job = work.find((w) => w.order_id === o.id);
    // Delivered or finished work keeps the resume it was made from
    if (job?.delivered_resume_path || (o.status === 'paid' && !job && made.has(o.id))) continue;
    const before = job ? job.intake_data : o.intake_data;
    if (before?.resume_path === path) continue;
    must(await admin.from('orders').update({ intake_data: add(o.intake_data) }).eq('id', o.id).select('id'));
    if (job) {
      const first = !before?.resume_path;
      const tell = first || !(Date.parse(job.intake_data?.resume_told_at ?? '') > now.getTime() - 3_600_000);
      must(await admin.from('service_fulfillments').update({ intake_data: add(job.intake_data, tell) }).eq('id', job.id).select('id'));
      if (tell) reached.push({ orderId: o.id, first });
    }
  }
  return reached;
}
