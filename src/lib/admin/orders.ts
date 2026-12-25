import { cleanIntake } from '@/lib/admin/rewrites';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ago, day, dayTime } from '@/components/admin/ui';
import { planMap } from '@/config/brand';
import { isTrialOrder } from '@/lib/payments/income';
import type { OrderRow, OrderStatus, ProfileRow } from '@/lib/supabase/types';

export const ORDER_STATUSES = ['pending_verification', 'paid', 'created', 'failed', 'refunded'] as const satisfies readonly OrderStatus[];
export const STATUS_TEXT: Record<OrderStatus, { text: string; tone: string }> = {
  pending_verification: { text: 'Check payment', tone: 'is-err' },
  paid: { text: 'Paid', tone: 'is-blue' },
  created: { text: 'Not paid yet', tone: '' },
  failed: { text: 'Failed', tone: 'is-warn' },
  refunded: { text: 'Refunded', tone: 'is-soft' },
};
export const isStatus = (v: unknown): v is OrderStatus => ORDER_STATUSES.includes(v as (typeof ORDER_STATUSES)[number]);
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/** Only what the screen shows. The proof path, phone number and raw payment data stay on the server. */
export interface OrderView {
  id: string;
  name: string;
  email: string;
  plan: string;
  amount: number;
  coupon: string | null;
  status: OrderStatus;
  reference: string | null;
  razorpay: boolean;
  hasProof: boolean;
  trial: boolean;
  placed: string;
  waited: string;
  paid: string | null;
  /** The piece of work this order paid for. */
  workId: string | null;
  /** Paid, but the work was never made. */
  noWork: boolean;
  /** Other orders that carry the same payment reference. */
  sameReference: { id: string; name: string; status: OrderStatus }[];
}

type Read<T> = PromiseLike<{ data: unknown; error: { message: string } | null; count?: number | null }> & { readonly __row?: T };
/** A failed read must never look like an empty list. */
export async function rows<T>(q: Read<T>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
async function total(q: PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number> {
  const { count, error } = await q;
  if (error || count == null) throw new Error(error?.message || 'no count came back');
  return count;
}
export { total as countOf };

/** Reads every row, however many the database hands out at a time. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, size = 1000): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const got = await rows<T>(page(all.length, all.length + size - 1));
    if (!got.length) return all;
    all.push(...got);
  }
}

/** Long id lists do not fit in one web address, so they go in parts. */
export async function byIds<T>(admin: SupabaseClient, table: string, columns: string, column: string, ids: readonly (string | null)[]): Promise<T[]> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const parts: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) parts.push(unique.slice(i, i + 100));
  return (await Promise.all(parts.map((p) => rows<T>(admin.from(table).select(columns).in(column, p))))).flat();
}

/** Keeps letters, digits and the marks found in names and emails, so typed text cannot change the filter. */
export const cleanSearch = (raw: string) =>
  raw.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}@.+\-_' ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

/** The first letters of an order id cover a range of ids. Null when the text cannot be an id. */
export function idRange(q: string): [string, string] | null {
  const hex = q.toLowerCase().replaceAll('-', '');
  if (!/^[0-9a-f]{4,32}$/.test(hex)) return null;
  const shape = (s: string) => s.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return [shape(hex.padEnd(32, '0')), shape(hex.padEnd(32, 'f'))];
}

const COLUMNS = 'id,user_id,plan_slug,amount_inr,coupon_code,payment_provider,payment_reference,payment_proof_path,intake_data,status,created_at,paid_at';
type Order = Pick<OrderRow, 'id' | 'user_id' | 'plan_slug' | 'amount_inr' | 'coupon_code' | 'payment_provider' | 'payment_reference' | 'payment_proof_path' | 'intake_data' | 'status' | 'created_at' | 'paid_at'>;
export type Person = Pick<ProfileRow, 'id' | 'full_name' | 'email'>;
export const planName = (slug: string) => planMap[slug as keyof typeof planMap]?.name ?? slug;
export const nameOf = (p?: Person, intake?: unknown) => p?.full_name?.trim() || cleanIntake(intake).full_name?.trim() || p?.email || 'Customer without a name';

async function toViews(admin: SupabaseClient, orders: Order[]): Promise<OrderView[]> {
  const waiting = orders.filter((o) => o.status === 'pending_verification' || o.status === 'failed');
  const [same, work] = await Promise.all([
    byIds<Pick<OrderRow, 'id' | 'user_id' | 'status' | 'payment_reference'>>(admin, 'orders', 'id,user_id,status,payment_reference', 'payment_reference', waiting.map((o) => o.payment_reference)),
    byIds<{ id: string; order_id: string }>(admin, 'service_fulfillments', 'id,order_id', 'order_id', orders.map((o) => o.id)),
  ]);
  const people = new Map((await byIds<Person>(admin, 'profiles', 'id,full_name,email', 'id', [...orders, ...same].map((o) => o.user_id))).map((p) => [p.id, p]));
  const workOf = new Map(work.map((w) => [w.order_id, w.id]));
  return orders.map((o) => ({
    id: o.id,
    name: nameOf(people.get(o.user_id), o.intake_data),
    email: people.get(o.user_id)?.email ?? '',
    plan: planName(o.plan_slug),
    amount: o.amount_inr,
    coupon: o.coupon_code,
    status: o.status,
    reference: o.payment_reference,
    razorpay: o.payment_provider.startsWith('razorpay'),
    hasProof: Boolean(o.payment_proof_path),
    trial: isTrialOrder(o),
    placed: dayTime(o.created_at),
    waited: ago(o.created_at),
    paid: o.paid_at && day(o.paid_at),
    workId: workOf.get(o.id) ?? null,
    noWork: o.status === 'paid' && !workOf.has(o.id),
    sameReference: waiting.includes(o)
      ? same.filter((x) => x.id !== o.id && x.payment_reference === o.payment_reference).map((x) => ({ id: x.id, name: nameOf(people.get(x.user_id)), status: x.status }))
      : [],
  }));
}

export const WAITING_SHOWN = 100;
/** Payments waiting for a check, oldest first. */
export async function readWaiting(admin: SupabaseClient): Promise<{ list: OrderView[]; total: number }> {
  const [list, n] = await Promise.all([
    rows<Order>(admin.from('orders').select(COLUMNS).eq('status', 'pending_verification').order('created_at').limit(WAITING_SHOWN)),
    total(admin.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'pending_verification')),
  ]);
  return { list: await toViews(admin, list), total: n };
}

export const PAGE_SIZE = 50;
const PEOPLE_SEARCHED = 100;
export interface OrderPage {
  list: OrderView[];
  counts: Record<OrderStatus, number>;
  total: number;
  page: number;
  pages: number;
  /** The words fit more customers than one search can look through. */
  tooMany: boolean;
}

export async function readOrders(admin: SupabaseClient, ask: { q: string; status: OrderStatus | null; page: number }): Promise<OrderPage> {
  const q = cleanSearch(ask.q);
  let filter = '';
  let tooMany = false;
  if (q) {
    const range = idRange(q);
    const [found, ids] = await Promise.all([
      rows<{ id: string }>(admin.from('profiles').select('id').or(`full_name.ilike.%${q}%,email.ilike.%${q}%`).order('created_at', { ascending: false }).limit(PEOPLE_SEARCHED + 1)),
      range ? rows<{ id: string }>(admin.from('orders').select('id').gte('id', range[0]).lte('id', range[1]).limit(PEOPLE_SEARCHED)) : [],
    ]);
    tooMany = found.length > PEOPLE_SEARCHED;
    // Bank apps print the reference with spaces
    const reference = /^[\d ]+$/.test(q) ? q.replaceAll(' ', '') : q;
    const parts = [`payment_reference.ilike.%${reference}%`, `intake_data->>full_name.ilike.%${q}%`];
    if (found.length) parts.push(`user_id.in.(${found.slice(0, PEOPLE_SEARCHED).map((p) => p.id).join(',')})`);
    if (ids.length) parts.push(`id.in.(${ids.map((o) => o.id).join(',')})`);
    filter = parts.join(',');
  }
  const n = await Promise.all(
    ORDER_STATUSES.map((s) => {
      const query = admin.from('orders').select('id', { count: 'exact', head: true }).eq('status', s);
      return total(filter ? query.or(filter) : query);
    }),
  );
  const counts = Object.fromEntries(ORDER_STATUSES.map((s, i) => [s, n[i]])) as Record<OrderStatus, number>;
  const all = ask.status ? counts[ask.status] : n.reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(all / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(ask.page) || 1));
  let query = admin.from('orders').select(COLUMNS);
  if (ask.status) query = query.eq('status', ask.status);
  if (filter) query = query.or(filter);
  const list = await rows<Order>(query.order('created_at', { ascending: false }).order('id').range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1));
  return { list: await toViews(admin, list), counts, total: all, page, pages, tooMany };
}

/** Groups of four, as bank apps print it. In a spreadsheet the spaces also keep all 12 digits visible. */
export const spaced = (reference: string) => (/^\d{12}$/.test(reference) ? reference.replace(/(\d{4})(?=\d)/g, '$1 ') : reference);

const EXPORT_COLUMNS = 'id,user_id,plan_slug,amount_inr,coupon_code,payment_provider,payment_reference,intake_data,status,created_at,paid_at';
/** Every order, oldest first, so an order placed during the download cannot push another one out. */
export async function exportRows(admin: SupabaseClient): Promise<unknown[][]> {
  const orders = await readAll<Omit<Order, 'payment_proof_path'>>((a, b) => admin.from('orders').select(EXPORT_COLUMNS).order('created_at').order('id').range(a, b));
  const people = new Map((await byIds<Person>(admin, 'profiles', 'id,full_name,email', 'id', orders.map((o) => o.user_id))).map((p) => [p.id, p]));
  return [
    ['Order', 'Ordered (India time)', 'Customer', 'Email', 'Plan', 'Amount in rupees', 'Offer code', 'Status', 'Paid with', 'UPI reference', 'Paid (India time)', 'Counts as income'],
    ...orders.map((o) => [
      o.id,
      stamp(o.created_at),
      nameOf(people.get(o.user_id), o.intake_data),
      people.get(o.user_id)?.email,
      planName(o.plan_slug),
      o.amount_inr,
      o.coupon_code,
      STATUS_TEXT[o.status]?.text ?? o.status,
      o.payment_provider.startsWith('razorpay') ? 'Razorpay' : 'UPI',
      o.payment_reference && spaced(o.payment_reference),
      o.paid_at && stamp(o.paid_at),
      isTrialOrder(o) ? 'No, test order' : o.status === 'paid' ? 'Yes' : 'No',
    ]),
  ];
}
/** 2026-12-25 14:30 in India time, which spreadsheets read as a date. */
export const stamp = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
