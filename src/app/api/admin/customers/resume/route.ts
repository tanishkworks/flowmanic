import { findResume, isId } from '@/lib/admin/customers';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';

export const runtime = 'nodejs';

/** A two minute link to a customer's resume. The browser sends the customer, never a file path. */
export const POST = ownerRoute(async ({ admin, body }) => {
  if (!isId(body.id)) throw new OwnerError('Open the customer again, then try the resume.');
  const path = await findResume(admin, body.id);
  if (!path) throw new OwnerError('This customer has not uploaded a resume.', 404);
  const { data, error } = await admin.storage.from('resumes').createSignedUrl(path, 120, { download: true });
  if (error || !data) throw new OwnerError('The resume file could not be opened. The customer may have to upload it again.', 502);
  return { url: data.signedUrl };
});
