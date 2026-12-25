import { readOpenJob } from '../_lib';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { includesApplying, parseApplications } from '@/lib/admin/rewrites';

export const runtime = 'nodejs';

/** Adds applications that were sent by hand to the customer's list, and raises the count. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const f = await readOpenJob(admin, body.id);
  if (!includesApplying(f.service_type)) throw new OwnerError('This plan does not include applying.');
  const parsed = parseApplications(body.lines);
  if (parsed.problem !== undefined) throw new OwnerError(parsed.problem);

  const rows = parsed.value.map((x) => ({ ...x, fulfillment_id: f.id, user_id: f.user_id, status: 'applied' }));
  const { error } = await admin.from('job_applications_log').insert(rows);
  if (error) throw new Error(error.message);

  // The automatic sender can change the count at the same moment, so only replace the number that was read
  let from = f.applications_completed || 0;
  let total: number | null = null;
  for (let i = 0; i < 4 && total === null; i++) {
    const { data: hit, error: failed } = await admin
      .from('service_fulfillments')
      .update({ applications_completed: from + rows.length })
      .eq('id', f.id)
      .eq('applications_completed', from)
      .select('id');
    if (failed) break;
    if (hit.length) total = from + rows.length;
    else from = (await admin.from('service_fulfillments').select('applications_completed').eq('id', f.id).maybeSingle()).data?.applications_completed ?? from;
  }
  // The lines are saved, so a missing count must not invite a second try
  return { added: rows.length, total };
});
