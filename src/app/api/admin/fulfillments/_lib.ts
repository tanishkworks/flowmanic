import type { SupabaseClient } from '@supabase/supabase-js';
import { OwnerError } from '@/lib/admin/owner';
import { isId } from '@/lib/admin/rewrites';
import type { FulfillmentRow } from '@/lib/supabase/types';

/** Reads one job by the id from the browser. */
export async function readJob(admin: SupabaseClient, id: unknown): Promise<FulfillmentRow> {
  if (!isId(id)) throw new OwnerError('We could not find that job. Reload the page.');
  const { data, error } = await admin.from('service_fulfillments').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new OwnerError('We could not find that job. Reload the page.', 404);
  return data as FulfillmentRow;
}

/** The same, for a change. An order that was refunded gets no more work. */
export async function readOpenJob(admin: SupabaseClient, id: unknown): Promise<FulfillmentRow> {
  const f = await readJob(admin, id);
  if (f.order_id) {
    const { data, error } = await admin.from('orders').select('status').eq('id', f.order_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (data && data.status !== 'paid') throw new OwnerError('This order is not paid or was refunded, so the job cannot be changed.', 409);
  }
  return f;
}
