import type { SupabaseClient } from '@supabase/supabase-js';
import { incomeInr, isTrialOrder } from '@/lib/payments/income';
import type { OrderRow } from '@/lib/supabase/types';

/** What the site counts, in the order the weekly email lists them. Vercel's free plan does not keep these events. */
export const COUNTED = {
  visit: 'Visits',
  visit_instagram: 'Visits from Instagram',
  resume_check_finished: 'Resume checks finished',
  resume_check_sample: 'Sample resume tried',
  check_unlock_pressed: 'Pressed unlock on a check',
  check_unlocked: 'Full results opened by signing in',
  job_match_used: 'Compared with a job post',
  rewrite_button_pressed: 'Rewrite button pressed',
} as const;
export type Counted = keyof typeof COUNTED;
export const isCounted = (x: unknown): x is Counted => typeof x === 'string' && Object.hasOwn(COUNTED, x);

const DAY = 86_400_000;
const inIndia = (t: number) => new Date(t + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** The seven full days before today (India time), next to the seven before those. Throws if the numbers cannot be read. */
export async function weeklyNumbers(admin: SupabaseClient, now = Date.now()): Promise<{ subject: string; lines: string[] }> {
  const today = inIndia(now);
  const from = inIndia(now - 7 * DAY);
  const before = inIndia(now - 14 * DAY);
  const [counts, orders] = await Promise.all([
    admin.from('site_counts').select('day,name,total').gte('day', before),
    admin.from('orders').select('id,payment_provider,status,amount_inr,paid_at').eq('status', 'paid'),
  ]);
  if (counts.error || orders.error) throw new Error(`the numbers were not read: ${(counts.error ?? orders.error)?.message}`);

  const rows = (counts.data ?? []) as { day: string; name: string; total: number }[];
  const sum = (name: string, a: string, b: string) => rows.filter((r) => r.name === name && r.day >= a && r.day < b).reduce((n, r) => n + r.total, 0);
  const paid = ((orders.data ?? []) as OrderRow[]).filter((o) => !isTrialOrder(o) && o.paid_at);
  const paidIn = (a: string, b: string) => paid.filter((o) => inIndia(Date.parse(o.paid_at!)) >= a && inIndia(Date.parse(o.paid_at!)) < b);
  const now7 = paidIn(from, today);

  return {
    subject: `Your week: ${sum('visit', from, today)} visits, ${sum('resume_check_finished', from, today)} resume checks, ${now7.length} paid orders`,
    lines: [
      `${from} to ${inIndia(now - DAY)} (the week before in brackets)`,
      ...Object.entries(COUNTED).map(([name, label]) => `${label}: ${sum(name, from, today)} (${sum(name, before, from)})`),
      `Paid orders: ${now7.length} (${paidIn(before, from).length})`,
      `Money received: ₹${incomeInr(now7)}`,
      '',
      'Your own visits are counted too, and some browsers block counting.',
    ],
  };
}
