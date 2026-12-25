import type { SupabaseClient } from '@supabase/supabase-js';
import { cache } from 'react';
import { ago, dueText, hoursLeft } from '@/components/admin/ui';
import { formatInr } from '@/config/brand';
import { byIds, countOf, nameOf, type Person, planName, readAll, rows } from '@/lib/admin/orders';
import { groupOf, needsResume, promise } from '@/lib/admin/rewrites';
import { incomeInr, isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, OrderRow } from '@/lib/supabase/types';

const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;

/** The date in India, as 2026-12-25. */
export const indiaDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
/** Midnight in India, some days before today. 0 is the start of today. */
export const indiaMidnight = (now: number, daysBack = 0) => Math.floor((now + IST) / DAY) * DAY - IST - daysBack * DAY;

type Paid = Pick<OrderRow, 'id' | 'payment_provider' | 'status' | 'amount_inr' | 'paid_at'>;

/** Income for each of the last days, newest first. Trial orders and refunds do not count. */
export function incomeByDay(orders: readonly Paid[], days: number, now: number): { start: number; inr: number }[] {
  return Array.from({ length: days }, (_, back) => {
    const start = indiaMidnight(now, back);
    const key = indiaDay(start);
    return { start, inr: incomeInr(orders.filter((o) => o.paid_at && indiaDay(Date.parse(o.paid_at)) === key)) };
  });
}

export interface Task {
  kind: 'payment' | 'rewrite';
  id: string;
  title: string;
  detail: string;
  href: string;
  late: boolean;
  /** When it came in, or for a rewrite when it is due. */
  at: number;
}

/** Late rewrites first, then payments, then the other rewrites. Late work can never push every payment off the list. */
export function nextToDo(tasks: readonly Task[], max = 6): Task[] {
  const inOrder = (list: Task[]) => list.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
  const late = inOrder(tasks.filter((t) => t.kind === 'rewrite' && t.late));
  const payments = inOrder(tasks.filter((t) => t.kind === 'payment'));
  const rest = inOrder(tasks.filter((t) => t.kind === 'rewrite' && !t.late));
  const lateShown = late.slice(0, max - Math.min(payments.length, max / 2));
  return [...lateShown, ...payments, ...rest].slice(0, max);
}

const some = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The one line at the top. null stands for a number that could not be read. */
export function headline(payments: number | null, rewrites: number | null): string {
  const parts = [payments ? some(payments, 'payment to check', 'payments to check') : '', rewrites ? some(rewrites, 'rewrite to deliver', 'rewrites to deliver') : ''].filter(Boolean);
  if (parts.length) return parts.join(' and ');
  return payments == null || rewrites == null ? 'Some of today could not be read' : 'Nothing needs you now';
}

type Order = Pick<OrderRow, 'id' | 'user_id' | 'plan_slug' | 'amount_inr' | 'payment_provider' | 'status' | 'created_at' | 'paid_at'>;
const ORDER = 'id,user_id,plan_slug,amount_inr,payment_provider,status,created_at,paid_at';
type Work = Pick<FulfillmentRow, 'id' | 'user_id' | 'order_id' | 'service_type' | 'status' | 'delivered_resume_path' | 'applications_completed' | 'intake_data' | 'created_at' | 'updated_at'>;
const WORK = 'id,user_id,order_id,service_type,status,delivered_resume_path,applications_completed,intake_data,created_at,updated_at';
const people = async (admin: SupabaseClient, list: { user_id: string }[]) =>
  new Map((await byIds<Person>(admin, 'profiles', 'id,full_name,email', 'id', list.map((x) => x.user_id))).map((p) => [p.id, p]));

async function readPayments(admin: SupabaseClient, now: number) {
  const waiting = () => admin.from('orders');
  const [first, count] = await Promise.all([
    rows<Order>(waiting().select(ORDER).eq('status', 'pending_verification').order('created_at').limit(6)),
    countOf(waiting().select('id', { count: 'exact', head: true }).eq('status', 'pending_verification')),
  ]);
  const who = await people(admin, first);
  const tasks = first.map(
    (o): Task => ({
      kind: 'payment',
      id: o.id,
      title: `Check ${formatInr(o.amount_inr)} from ${nameOf(who.get(o.user_id))}`,
      detail: `${planName(o.plan_slug)}. Ordered ${ago(o.created_at, now)}.`,
      href: '/admin/orders',
      late: false,
      at: Date.parse(o.created_at),
    }),
  );
  return { count, tasks };
}

/** Work that ends in a file for the customer, by the same rule as the delivery desk. The menu shows this number too. */
export const readRewrites = cache(async (admin: SupabaseClient) => {
  const now = Date.now();
  const open = await readAll<Work>((a, b) =>
    admin.from('service_fulfillments').select(WORK).in('service_type', ['resume_remake', 'interview_bundle']).not('order_id', 'is', null).neq('status', 'completed').order('created_at').order('id').range(a, b),
  );
  const orders = new Map((await byIds<Order>(admin, 'orders', ORDER, 'id', open.map((f) => f.order_id))).map((o) => [o.id, o]));
  const due = open
    .filter((f) => groupOf(f, orders.get(f.order_id ?? '')) === 'todo')
    .map((f) => {
      const order = orders.get(f.order_id ?? '');
      const { from, hours } = promise(f, order);
      if (needsResume(f, order)) return { ...f, at: Infinity, left: null };
      return { ...f, at: Date.parse(from) + hours * 3_600_000, left: hoursLeft(from, hours, now) };
    })
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
  const first = due.slice(0, 6);
  const who = await people(admin, first);
  const tasks = first.map(
    (f): Task => ({
      kind: 'rewrite',
      id: f.id,
      title: `Deliver to ${nameOf(who.get(f.user_id))}`,
      detail: `${planName(f.service_type)}, ${f.left === null ? 'waiting for their resume' : dueText(f.left)}`,
      href: `/admin/rewrites?id=${f.id}`,
      late: f.left !== null && f.left < 0,
      at: f.at,
    }),
  );
  return { count: due.length, late: due.filter((f) => f.left !== null && f.left < 0).length, tasks };
});

export const CHART_DAYS = 14;
async function readIncome(admin: SupabaseClient, now: number) {
  const since = new Date(indiaMidnight(now, 29)).toISOString();
  const paid = await readAll<Paid>((a, b) =>
    admin.from('orders').select('id,payment_provider,status,amount_inr,paid_at').eq('status', 'paid').gte('paid_at', since).order('paid_at').order('id').range(a, b),
  );
  return { month: incomeInr(paid), days: incomeByDay(paid, CHART_DAYS, now) };
}

const readSignUps = (admin: SupabaseClient, now: number) =>
  countOf(admin.from('profiles').select('id', { count: 'exact', head: true }).neq('role', 'admin').gte('created_at', new Date(now - 7 * DAY).toISOString()));

/** The database lets every account with the admin role read everything, so there must be exactly one. */
const readAdmins = (admin: SupabaseClient) => countOf(admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin'));

export interface Happened {
  key: string;
  at: string;
  text: string;
  detail: string;
  href?: string;
}
async function readActivity(admin: SupabaseClient, max = 10): Promise<Happened[]> {
  const newest = { ascending: false };
  const [signUps, placed, paid, done] = await Promise.all([
    rows<Person & { created_at: string }>(admin.from('profiles').select('id,full_name,email,created_at').neq('role', 'admin').order('created_at', newest).limit(max)),
    rows<Order>(admin.from('orders').select(ORDER).order('created_at', newest).limit(max)),
    rows<Order>(admin.from('orders').select(ORDER).not('paid_at', 'is', null).order('paid_at', newest).limit(max)),
    rows<Work>(admin.from('service_fulfillments').select(WORK).eq('status', 'completed').order('updated_at', newest).limit(max)),
  ]);
  const who = await people(admin, [...placed, ...paid, ...done]);
  const order = (o: Order) => ({ detail: `${planName(o.plan_slug)}, ${formatInr(o.amount_inr)}${isTrialOrder(o) ? '. Test, not counted.' : ''}`, href: `/admin/orders?q=${o.id.slice(0, 8)}` });
  return [
    ...signUps.map((p) => ({ key: `s${p.id}`, at: p.created_at, text: `${nameOf(p)} signed up`, detail: p.full_name ? (p.email ?? '') : '' })),
    ...placed.map((o) => ({ key: `o${o.id}`, at: o.created_at, text: `${nameOf(who.get(o.user_id))} placed an order`, ...order(o) })),
    ...paid.map((o) => ({ key: `p${o.id}`, at: o.paid_at!, text: `Payment from ${nameOf(who.get(o.user_id))} confirmed`, ...order(o) })),
    ...done.map((f) => ({ key: `d${f.id}`, at: f.updated_at, text: `Files delivered to ${nameOf(who.get(f.user_id))}`, detail: planName(f.service_type), href: `/admin/rewrites?id=${f.id}` })),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, max);
}

/** Each part is null when it could not be read, so one failure never hides the rest or shows as a zero. */
export async function readToday(admin: SupabaseClient, now = Date.now()) {
  const part = <T,>(name: string, work: Promise<T>): Promise<T | null> =>
    work.catch((e) => {
      console.error(`[admin] ${name} not read:`, e instanceof Error ? e.message : e);
      return null;
    });
  const [payments, rewrites, income, signUps, activity, admins] = await Promise.all([
    part('payments', readPayments(admin, now)),
    part('rewrites', readRewrites(admin)),
    part('income', readIncome(admin, now)),
    part('sign-ups', readSignUps(admin, now)),
    part('activity', readActivity(admin)),
    part('admins', readAdmins(admin)),
  ]);
  return { payments, rewrites, income, signUps, activity, admins, now };
}
export type Today = Awaited<ReturnType<typeof readToday>>;
