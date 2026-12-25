import { isId, readMail } from '@/lib/admin/customers';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { emailCustomer } from '@/lib/customer-mail';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/** Sends one email to one customer. The address always comes from the database, never from the request. */
export const POST = ownerRoute(async ({ admin, body }) => {
  if (!isId(body.id)) throw new OwnerError('Open the customer again, then write the email.');
  const mail = readMail(body);
  if ('error' in mail) throw new OwnerError(mail.error);

  const { data: person, error } = await admin.from('profiles').select('email').eq('id', body.id).maybeSingle();
  if (error) throw error;
  if (!person) throw new OwnerError('This customer no longer exists.', 404);
  if (!person.email) throw new OwnerError('This customer has no email address.', 409);

  const [one, all] = await Promise.all([rateLimit(`owner-mail:${body.id}`, 5, 3600), rateLimit('owner-mail', 30, 3600)]);
  if (!one.ok) throw new OwnerError('You tried to email this customer 5 times in the last hour. Nothing was sent now. Please wait an hour.', 429);
  if (!all.ok) throw new OwnerError('You tried to send 30 emails in the last hour. Nothing was sent now. Please wait an hour.', 429);

  return { sent: await emailCustomer(person.email, mail.subject, mail.message.split('\n')) };
});
