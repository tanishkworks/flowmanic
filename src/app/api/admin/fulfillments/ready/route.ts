import { readOpenJob } from '../_lib';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { isRewrite, needsLinkedIn } from '@/lib/admin/rewrites';
import { emailCustomer, readyEmail } from '@/lib/customer-mail';

export const runtime = 'nodejs';

/** Marks a rewrite as finished and tells the customer. Pressing it twice sends one email. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const f = await readOpenJob(admin, body.id);
  if (!isRewrite(f.service_type)) throw new OwnerError('This plan has no rewrite to finish.');

  if (needsLinkedIn(f)) throw new OwnerError('Write the LinkedIn headline and About first. This plan includes both.', 409);

  // The checks inside the update mean only one press ever wins
  const { data: done, error } = await admin
    .from('service_fulfillments')
    .update({ status: 'completed' })
    .eq('id', f.id)
    .neq('status', 'completed')
    .not('delivered_resume_path', 'is', null)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!done) throw new OwnerError(f.status === 'completed' ? 'This rewrite is already finished. Reload the page.' : 'Upload the finished PDF first.', 409);

  const { data: customer } = await admin.from('profiles').select('email').eq('id', f.user_id).maybeSingle();
  const [subject, lines] = readyEmail(f.service_type === 'interview_bundle');
  return { emailed: await emailCustomer(customer?.email, subject, lines) };
});
