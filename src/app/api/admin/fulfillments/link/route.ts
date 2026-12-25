import { readJob } from '../_lib';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { isUploadKind, pathOf } from '@/lib/admin/rewrites';

export const runtime = 'nodejs';

/** A link to one file of a job. It works for two minutes. The browser names the file kind, never a path. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const kind = body.kind;
  if (kind !== 'original' && !isUploadKind(kind)) throw new OwnerError('Unknown file. Reload the page.');
  const f = await readJob(admin, body.id);
  let profileResume: string | null = null;
  if (kind === 'original') {
    const { data, error } = await admin.from('profiles').select('current_resume_path').eq('id', f.user_id).maybeSingle();
    if (error) throw new Error(error.message);
    profileResume = data?.current_resume_path ?? null;
  }
  const path = pathOf(f, kind, profileResume);
  if (!path) throw new OwnerError('There is no such file for this customer.', 404);
  const { data, error } = await admin.storage.from('resumes').createSignedUrl(path, 120);
  if (error || !data?.signedUrl) throw new OwnerError('The file did not open. It may have been deleted. Please try again.', 502);
  return { url: data.signedUrl };
});
