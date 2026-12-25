import type { SupabaseClient } from '@supabase/supabase-js';
import { dueText, hoursLeft } from '@/components/admin/ui';
import { brand, formatInr } from '@/config/brand';
import { byIds, planName, readAll, rows } from '@/lib/admin/orders';
import { groupOf, needsResume, promise } from '@/lib/admin/rewrites';
import type { FulfillmentRow, OrderRow } from '@/lib/supabase/types';

/** The owner hears about a deadline this many hours before it passes. */
export const WARN_HOURS = 12;

/** Which reminder is due now: one before the deadline, one when it passes, then one a day. Null when it is too early. */
export function reminderFor(from: string, hours: number, now: number): string | null {
  const left = hoursLeft(from, hours, now);
  if (left >= WARN_HOURS) return null;
  // The start time is part of it, so a corrected payment reference is reminded about again
  return `${left >= 0 ? 'soon' : `late${Math.floor((-left - 1) / 24)}`} ${from}`;
}

type Order = Pick<OrderRow, 'id' | 'plan_slug' | 'amount_inr' | 'status' | 'created_at' | 'paid_at' | 'intake_data'> & { due_told: string | null };
const ORDER = 'id,plan_slug,amount_inr,status,created_at,paid_at,intake_data,due_told';
type Work = Pick<FulfillmentRow, 'id' | 'order_id' | 'service_type' | 'status' | 'delivered_resume_path' | 'applications_completed' | 'intake_data' | 'created_at'> & { due_told: string | null };
const WORK = 'id,order_id,service_type,status,delivered_resume_path,applications_completed,intake_data,created_at,due_told';

interface Due {
  table: 'orders' | 'service_fulfillments';
  id: string;
  mark: string;
  left: number;
  line: string;
}

/** Tells the owner about payments and rewrites that are close to their promised time or past it. Returns how many. */
export async function remindOwner(admin: SupabaseClient, send: (subject: string, lines: string[]) => Promise<boolean>, now = Date.now()): Promise<number> {
  const [waiting, open] = await Promise.all([
    readAll<Order>((a, b) => admin.from('orders').select(ORDER).eq('status', 'pending_verification').order('created_at').order('id').range(a, b)),
    readAll<Work>((a, b) =>
      admin.from('service_fulfillments').select(WORK).in('service_type', ['resume_remake', 'interview_bundle']).not('order_id', 'is', null).neq('status', 'completed').order('created_at').order('id').range(a, b),
    ),
  ]);
  const orders = new Map((await byIds<Order>(admin, 'orders', ORDER, 'id', open.map((w) => w.order_id))).map((o) => [o.id, o]));

  const due: Due[] = [];
  const add = (row: { id: string; due_told: string | null }, table: Due['table'], from: string, hours: number, text: string) => {
    const mark = reminderFor(from, hours, now);
    if (!mark || mark === row.due_told) return;
    const left = hoursLeft(from, hours, now);
    due.push({ table, id: row.id, mark, left, line: `${text}: ${dueText(left)}` });
  };
  for (const o of waiting) add(o, 'orders', o.intake_data?.reference_sent_at ?? o.created_at, brand.paymentCheckHours, `Check payment, ${formatInr(o.amount_inr)}, order ${o.id.slice(0, 8)}`);
  for (const w of open) {
    const order = orders.get(w.order_id ?? '');
    if (groupOf(w, order) !== 'todo' || needsResume(w, order)) continue;
    const { from, hours } = promise(w, order);
    add(w, 'service_fulfillments', from, hours, `Deliver ${planName(w.service_type).toLowerCase()}, order ${(w.order_id ?? '').slice(0, 8)}`);
  }
  if (!due.length) return 0;

  due.sort((a, b) => a.left - b.left);
  const late = due.filter((d) => d.left < 0).length;
  const subject = late ? `Late: ${late} ${late === 1 ? 'promise' : 'promises'} to customers` : `Due soon: ${due.length} ${due.length === 1 ? 'thing' : 'things'} to finish`;
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.flowmanic.tech';
  // Nothing is marked when no message went out, so the next run tries again
  if (!(await send(subject, [...due.map((d) => d.line), '', `Payments: ${site}/admin/orders`, `Rewrites: ${site}/admin/rewrites`]))) throw new Error('no reminder could be sent');
  await Promise.all(due.map((d) => rows(admin.from(d.table).update({ due_told: d.mark }).eq('id', d.id).select('id'))));
  return due.length;
}
