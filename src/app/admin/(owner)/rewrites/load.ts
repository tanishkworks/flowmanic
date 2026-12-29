import type { SupabaseClient } from '@supabase/supabase-js';
import type { Job, QueueItem } from '@/components/admin/RewriteTypes';
import { dayTime, hoursLeft } from '@/components/admin/ui';
import { planMap } from '@/config/brand';
import { cleanIntake, groupOf, isId, needsResume, pathOf, promise } from '@/lib/admin/rewrites';
import { isTrialOrder } from '@/lib/payments/income';
import type { FulfillmentRow, OrderRow, ProfileRow } from '@/lib/supabase/types';

const OPEN_LIMIT = 500;
const DONE_LIMIT = 100;

type Listed = Pick<FulfillmentRow, 'id' | 'user_id' | 'order_id' | 'service_type' | 'status' | 'created_at' | 'delivered_resume_path' | 'applications_completed' | 'intake_data'>;
type ListedOrder = Pick<OrderRow, 'id' | 'status' | 'paid_at' | 'payment_provider'>;

const unpaid = (o: ListedOrder | null | undefined) => (!o || o.status === 'paid' ? null : o.status === 'refunded' ? 'Refunded' : 'Not paid');

/** Reads rows by id, a hundred at a time, because the ids travel in the web address. */
async function byIds<T extends { id: string }>(admin: SupabaseClient, table: string, columns: string, ids: (string | null)[]): Promise<Map<string, T>> {
  const all = [...new Set(ids.filter((x): x is string => !!x))];
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(all.length / 100) }, async (_, i) => {
      const { data, error } = await admin.from(table).select(columns).in('id', all.slice(i * 100, i * 100 + 100));
      if (error) throw new Error(error.message);
      return data as unknown as T[];
    }),
  );
  return new Map(parts.flat().map((r) => [r.id, r]));
}

export async function loadQueue(admin: SupabaseClient): Promise<{ items: QueueItem[]; openCut: number; doneCut: number }> {
  const columns = 'id,user_id,order_id,service_type,status,created_at,delivered_resume_path,applications_completed,intake_data';
  // Work always belongs to an order. Anything else is not from the shop.
  const list = () => admin.from('service_fulfillments').select(columns, { count: 'exact' }).not('order_id', 'is', null);
  const [open, done] = await Promise.all([
    list().neq('status', 'completed').order('created_at', { ascending: true }).limit(OPEN_LIMIT),
    list().eq('status', 'completed').order('updated_at', { ascending: false }).limit(DONE_LIMIT),
  ]);
  if (open.error || done.error) throw new Error((open.error ?? done.error)!.message);
  const rows = [...open.data, ...done.data] as Listed[];
  const [orders, people] = await Promise.all([
    byIds<ListedOrder>(admin, 'orders', 'id,status,paid_at,payment_provider', rows.map((r) => r.order_id)),
    byIds<Pick<ProfileRow, 'id' | 'full_name' | 'email'>>(admin, 'profiles', 'id,full_name,email', rows.map((r) => r.user_id)),
  ]);

  const items = rows.map((f): QueueItem => {
    const order = f.order_id ? orders.get(f.order_id) : null;
    const p = people.get(f.user_id);
    const intake = cleanIntake(f.intake_data);
    const group = groupOf(f, order);
    const { from, hours } = promise(f, order);
    const noResume = group === 'todo' && needsResume(f, order);
    return {
      id: f.id,
      name: p?.full_name || intake.full_name || p?.email || 'Customer',
      plan: planMap[f.service_type].shortName,
      role: intake.target_role || 'no role given',
      status: f.status,
      group,
      left: group === 'todo' && !noResume ? hoursLeft(from, hours) : null,
      noResume,
      unpaid: unpaid(order),
      trial: !!order && isTrialOrder(order),
    };
  });
  // Most urgent first, then those that wait for the customer's resume. The finished ones keep their order, newest first.
  const todo = items.filter((x) => x.group === 'todo').sort((a, b) => (a.left ?? Infinity) - (b.left ?? Infinity) || 0);
  return {
    items: [...todo, ...items.filter((x) => x.group !== 'todo')],
    openCut: Math.max(0, (open.count ?? 0) - open.data.length),
    doneCut: Math.max(0, (done.count ?? 0) - done.data.length),
  };
}

/** One job with only what the screen shows. File paths stay on the server. */
export async function loadJob(admin: SupabaseClient, id: string): Promise<Job | null> {
  if (!isId(id)) return null;
  const { data, error } = await admin.from('service_fulfillments').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const f = data as FulfillmentRow;
  const [person, bought] = await Promise.all([
    admin.from('profiles').select('full_name,email,whatsapp_number,linkedin_url,current_resume_path').eq('id', f.user_id).maybeSingle(),
    f.order_id ? admin.from('orders').select('id,status,paid_at,payment_provider').eq('id', f.order_id).maybeSingle() : null,
  ]);
  if (person.error || bought?.error) throw new Error((person.error ?? bought?.error)!.message);
  const p = person.data as Pick<ProfileRow, 'full_name' | 'email' | 'whatsapp_number' | 'linkedin_url' | 'current_resume_path'> | null;
  const order = (bought?.data ?? null) as ListedOrder | null;
  const intake = cleanIntake(f.intake_data);
  const group = groupOf(f, order);
  const { from, hours } = promise(f, order);
  const noResume = group === 'todo' && needsResume(f, order);

  return {
    id: f.id,
    userId: f.user_id,
    name: p?.full_name || intake.full_name || p?.email || 'Customer',
    email: p?.email || null,
    phone: p?.whatsapp_number || intake.whatsapp_number || null,
    plan: f.service_type,
    status: f.status,
    group,
    left: group === 'todo' && !noResume ? hoursLeft(from, hours) : null,
    noResume,
    since: order?.paid_at ? `Paid ${dayTime(order.paid_at)}` : `Asked ${dayTime(f.created_at)}`,
    unpaid: unpaid(order),
    facts: [
      ['Role', intake.target_role],
      ['Experience', intake.experience_level],
      ['Cities', intake.preferred_locations],
      ['LinkedIn', intake.linkedin_url || p?.linkedin_url],
      ['Email', p?.email || intake.email],
    ].filter((x): x is [string, string] => !!x[1]),
    notes: intake.notes || null,
    flaws: f.audit_notes?.flaws ?? [],
    bullet: f.audit_notes?.rewritten_bullet ?? '',
    linkedin: { headline: f.audit_notes?.linkedin_headline ?? '', about: f.audit_notes?.linkedin_about ?? '' },
    has: {
      original: !!pathOf(f, 'original', p?.current_resume_path),
      resume: !!f.delivered_resume_path,
      docx: !!f.delivered_docx_path,
      report: !!f.audit_pdf_path,
    },
    readable: !!intake.resume_path || !!f.delivered_resume_path,
    /** Changes when the file changes, so the text is read again */
    version: f.delivered_resume_path?.match(/_(\d{10,16})_/)?.[1] ?? '',
    applied: f.applications_completed || 0,
    sheet: f.live_tracker_url ?? '',
  };
}
