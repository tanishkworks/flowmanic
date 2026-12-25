import { readOpenJob } from '../_lib';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { isDeliverable, isUploadKind, UPLOADS } from '@/lib/admin/rewrites';

export const runtime = 'nodejs';

/** Records a file that the browser has just put in the customer's deliverables folder. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const f = await readOpenJob(admin, body.id);
  if (!isUploadKind(body.kind) || !isDeliverable(f.user_id, body.kind, body.path)) throw new OwnerError('This file is not in the right folder. Reload the page and upload it again.');
  // Storage makes no link for a file that is not there
  const { error: gone } = await admin.storage.from('resumes').createSignedUrl(body.path, 60);
  if (gone) throw new OwnerError('The file did not arrive. Please upload it again.', 409);
  const { error } = await admin
    .from('service_fulfillments')
    .update({ [UPLOADS[body.kind].column]: body.path })
    .eq('id', f.id)
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return {};
});
