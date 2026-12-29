import { readOpenJob } from '../_lib';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { checkCount, checkLinkedIn, checkNotes, checkSheetLink, includesApplying, isRewrite } from '@/lib/admin/rewrites';
import type { FulfillmentRow } from '@/lib/supabase/types';

export const runtime = 'nodejs';

const need = <T,>(c: { value: T; problem?: undefined } | { problem: string; value?: undefined }): T => {
  if (c.problem !== undefined) throw new OwnerError(c.problem);
  return c.value as T;
};

/** Saves one thing on a job: status, notes, linkedin, applications_completed or live_tracker_url. Every other field is ignored. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const f = await readOpenJob(admin, body.id);
  const patch: Partial<FulfillmentRow> = {};

  if ('status' in body) {
    const to = body.status;
    if (to === 'completed' && isRewrite(f.service_type)) throw new OwnerError('Use the "Finish and email the customer" button for a rewrite.');
    if (to !== 'submitted' && to !== 'in_review' && to !== 'in_progress' && to !== 'completed') throw new OwnerError('Unknown status. Reload the page.');
    if (f.status === 'completed') throw new OwnerError('This job is already finished. Reload the page.', 409);
    patch.status = to;
  }
  if ('notes' in body) patch.audit_notes = { ...f.audit_notes, ...need(checkNotes(body.notes)) };
  if ('linkedin' in body) patch.audit_notes = { ...f.audit_notes, ...patch.audit_notes, ...need(checkLinkedIn(body.linkedin)) };
  if ('applications_completed' in body || 'live_tracker_url' in body) {
    if (!includesApplying(f.service_type)) throw new OwnerError('This plan does not include applying.');
    if ('applications_completed' in body) patch.applications_completed = need(checkCount(body.applications_completed));
    if ('live_tracker_url' in body) patch.live_tracker_url = need(checkSheetLink(body.live_tracker_url));
  }
  if (!Object.keys(patch).length) throw new OwnerError('There was nothing to save.');

  let q = admin.from('service_fulfillments').update(patch).eq('id', f.id);
  // A status chosen in an old tab must not reopen a job that was finished meanwhile
  if (patch.status) q = q.neq('status', 'completed');
  const { data, error } = await q.select('id').maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new OwnerError('This job changed meanwhile. Reload the page.', 409);
  return { saved: patch };
});
