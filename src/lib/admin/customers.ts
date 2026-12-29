import { isCustomerFile } from '@/lib/admin/rewrites';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readLead, type CheckLead } from '@/lib/check-lead';
import { incomeInr, isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, OrderRow, ProfileRow } from '@/lib/supabase/types';

export const PER_PAGE = 50;
export type Show = 'all' | 'paid' | 'never' | 'contact';
export const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

/* ---------- search ---------- */

/** One "column contains text" test for PostgREST's or=(...). Nothing typed by a person can end the value or add a filter. */
function contains(column: string, pattern: string): string {
  const value = /[,()"]/.test(pattern) ? `"${pattern.replace(/[\\"]/g, '\\$&')}"` : pattern;
  return `${column}.ilike.${value}`;
}

/** The or=(...) filter for a search by name, email or phone. Null when there is nothing to search for. */
export function searchFilter(raw: string): string | null {
  // eslint-disable-next-line no-control-regex
  const q = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  if (!q) return null;
  // % _ and \ are special in LIKE. PostgREST also turns * into %, with no way to escape it, so * matches any one character.
  const text = `%${q.replace(/[\\%_]/g, '\\$&').replaceAll('*', '_')}%`;
  const tests = [contains('full_name', text), contains('email', text)];
  if (/^[\d\s()+.-]+$/.test(q) && /\d/.test(q)) {
    const digits = q.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/^91(?=\d{10}$)/, '');
    // A full number is found however its digits were spaced when the customer typed it
    tests.push(contains('whatsapp_number', `%${digits.length >= 8 ? [...digits].join('%') : digits}%`));
  }
  return tests.join(',');
}

/* ---------- one line of the list ---------- */

type OrderBit = Pick<OrderRow, 'id' | 'user_id' | 'status' | 'amount_inr' | 'payment_provider'>;
type WorkBit = Pick<FulfillmentRow, 'id' | 'user_id' | 'service_type' | 'status'>;
type Person = Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'whatsapp_number' | 'created_at'>;
export interface CustomerLine extends Person {
  orders: number;
  trials: number;
  paidInr: number;
  toCheck: number;
  unpaid: number;
  openWork: WorkBit[];
  /** Their resume check, once they signed in to see it */
  lead?: CheckLead;
}

export function summarise(p: Person, orders: readonly OrderBit[], work: readonly WorkBit[]): CustomerLine {
  const mine = orders.filter((o) => o.user_id === p.id);
  const real = mine.filter((o) => !isTrialOrder(o));
  return {
    ...p,
    orders: real.length,
    trials: mine.length - real.length,
    paidInr: incomeInr(mine),
    toCheck: mine.filter((o) => o.status === 'pending_verification').length,
    unpaid: mine.filter((o) => o.status === 'created').length,
    openWork: work.filter((w) => w.user_id === p.id && w.status !== 'completed'),
  };
}

/* ---------- reading ---------- */

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null; count: number | null }>;

/** Reads every row, however many the database hands over at a time. Throws when a read fails. */
export async function everyRow<T>(read: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await read(rows.length, rows.length + 999);
    if (error || !data) throw new Error(`Reading failed: ${error?.message || 'no answer'}`);
    rows.push(...(data as T[]));
    if (!data.length || rows.length >= (count ?? 0)) return rows;
  }
}

/** Resume check scores and contact permission, by customer. They sit in the accounts, which are read 1000 at a time. */
export async function readLeads(admin: SupabaseClient): Promise<Map<string, CheckLead>> {
  const leads = new Map<string, CheckLead>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Reading accounts failed: ${error.message}`);
    for (const u of data.users) {
      const lead = readLead(u.app_metadata);
      if (lead) leads.set(u.id, lead);
    }
    if (data.users.length < 1000) return leads;
  }
}

/** Everyone who said we may contact them, newest permission first, for a spreadsheet. Nobody else is ever in it. */
export async function contactRows(admin: SupabaseClient, stamp: (iso: string) => string): Promise<unknown[][]> {
  const leads = [...(await readLeads(admin))].filter(([, l]) => l.contact).sort((a, b) => (b[1].contact_at ?? '').localeCompare(a[1].contact_at ?? ''));
  const people = new Map<string, Person>();
  for (let i = 0; i < leads.length; i += 200) {
    const { data, error } = await admin.from('profiles').select(PERSON).in('id', leads.slice(i, i + 200).map(([id]) => id)).eq('role', 'user');
    if (error || !data) throw new Error(`Reading customers failed: ${error?.message || 'no answer'}`);
    for (const p of data as Person[]) people.set(p.id, p);
  }
  return [
    ['Name', 'Email', 'WhatsApp', 'Resume score', 'Checked (India time)', 'Said yes to contact (India time)'],
    ...leads.flatMap(([id, l]) => {
      const p = people.get(id);
      return p ? [[p.full_name, p.email, p.whatsapp_number, l.score, l.checked_at && stamp(l.checked_at), l.contact_at && stamp(l.contact_at)]] : [];
    }),
  ];
}

const ORDER_BITS = 'id, user_id, status, amount_inr, payment_provider';
const PERSON = 'id, full_name, email, whatsapp_number, created_at';

/** One page of customers, newest first. The owner's own account is left out. */
export async function listCustomers(admin: SupabaseClient, { q, show, page }: { q: string; show: Show; page: number }) {
  const filter = searchFilter(q);
  const people = (columns: string, head = false) => {
    const query = admin.from('profiles').select(columns, { count: 'exact', head }).eq('role', 'user');
    return filter ? query.or(filter) : query;
  };
  const pageOf = (total: number) => Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / PER_PAGE)));

  // The list still opens without the scores, but a list of who may be contacted must never be a guess
  const leads = await readLeads(admin).catch((e: unknown) => {
    if (show === 'contact') throw e;
    return new Map<string, CheckLead>();
  });

  let total: number;
  let at: number;
  let rows: Person[];
  if (show === 'all') {
    const { count, error } = await people('id', true);
    if (error || count == null) throw new Error(`Counting customers failed: ${error?.message || 'no answer'}`);
    total = count;
    at = pageOf(total);
    const { data, error: readError } = await people(PERSON)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range((at - 1) * PER_PAGE, at * PER_PAGE - 1);
    if (readError || !data) throw new Error(`Reading customers failed: ${readError?.message || 'no answer'}`);
    rows = data as unknown as Person[];
  } else {
    // Orders sit in another table, so match the two lists here
    const [orders, ids] = await Promise.all([
      show === 'contact' ? [] : everyRow<OrderBit>((from, to) => admin.from('orders').select(ORDER_BITS, { count: 'exact' }).order('id').range(from, to)),
      everyRow<{ id: string }>((from, to) =>
        people('id, created_at').order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to),
      ),
    ]);
    const having = new Set(orders.filter((o) => show === 'never' || (o.status === 'paid' && !isTrialOrder(o))).map((o) => o.user_id));
    const hits = ids.filter((p) => (show === 'contact' ? leads.get(p.id)?.contact : having.has(p.id) === (show === 'paid'))).map((p) => p.id);
    total = hits.length;
    at = pageOf(total);
    const slice = hits.slice((at - 1) * PER_PAGE, at * PER_PAGE);
    const { data, error } = slice.length ? await admin.from('profiles').select(PERSON).in('id', slice) : { data: [], error: null };
    if (error || !data) throw new Error(`Reading customers failed: ${error?.message || 'no answer'}`);
    rows = (data as Person[]).sort((a, b) => slice.indexOf(a.id) - slice.indexOf(b.id));
  }

  const ids = rows.map((r) => r.id);
  const [orders, work] = ids.length
    ? await Promise.all([
        everyRow<OrderBit>((from, to) =>
          admin.from('orders').select(ORDER_BITS, { count: 'exact' }).in('user_id', ids).order('id').range(from, to),
        ),
        everyRow<WorkBit>((from, to) =>
          admin
            .from('service_fulfillments')
            .select('id, user_id, service_type, status', { count: 'exact' })
            .in('user_id', ids)
            .neq('status', 'completed')
            .order('id')
            .range(from, to),
        ),
      ])
    : [[], []];
  return { total, page: at, lines: rows.map((p) => ({ ...summarise(p, orders, work), lead: leads.get(p.id) })) };
}

/* ---------- resume ---------- */

/** Customers can write these paths themselves, so only a file in their own folder counts. The newest known file comes first. */
export function ownResume(id: string, paths: readonly unknown[]): string | null {
  return paths.find((p): p is string => isCustomerFile(id, p)) ?? null;
}

/** The customer's resume: the one in their profile, or else the one sent with their newest order. */
export async function findResume(admin: SupabaseClient, id: string): Promise<string | null> {
  const [person, orders] = await Promise.all([
    admin.from('profiles').select('current_resume_path').eq('id', id).maybeSingle(),
    admin.from('orders').select('intake_data').eq('user_id', id).order('created_at', { ascending: false }).limit(20),
  ]);
  if (person.error || orders.error) throw new Error(`Looking up the resume failed: ${(person.error ?? orders.error)?.message}`);
  return ownResume(id, [person.data?.current_resume_path, ...(orders.data ?? []).map((o) => o.intake_data?.resume_path)]);
}

/* ---------- writing an email ---------- */

export const MAIL_LIMITS = { subject: 120, message: 4000 } as const;

export function readMail(body: { subject?: unknown; message?: unknown }): { subject: string; message: string } | { error: string } {
  // A subject is one line. Line breaks in it could add mail headers.
  // eslint-disable-next-line no-control-regex
  const subject = typeof body.subject === 'string' ? body.subject.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim() : '';
  const message = typeof body.message === 'string' ? body.message.replace(/\r\n?/g, '\n').trim() : '';
  if (!subject) return { error: 'Write a subject first.' };
  if (subject.length > MAIL_LIMITS.subject) return { error: `Keep the subject under ${MAIL_LIMITS.subject} letters.` };
  if (!message) return { error: 'Write a message first.' };
  if (message.length > MAIL_LIMITS.message) return { error: `Keep the message under ${MAIL_LIMITS.message} letters.` };
  return { subject, message };
}
