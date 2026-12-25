import { isUuid } from '@/lib/admin/orders';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';

export const runtime = 'nodejs';

/** A link to the payment screenshot that works for two minutes. The browser sends an order id, never a file path. */
export const POST = ownerRoute(async ({ admin, body }) => {
  if (!isUuid(body.order_id)) throw new OwnerError('Unknown order. Refresh the page and try again.');
  const { data: order, error } = await admin.from('orders').select('user_id,payment_proof_path').eq('id', body.order_id).maybeSingle();
  if (error) throw new Error(error.message);
  const path: string | null = order?.payment_proof_path ?? null;
  if (!path) throw new OwnerError('This order has no payment screenshot.', 404);
  // Customers send this path, so only one plain file name in their own folder is opened
  const folder = `${order!.user_id}/payment_proofs/`;
  if (!path.startsWith(folder) || !/^[\w-][\w.-]*$/.test(path.slice(folder.length))) throw new OwnerError('This screenshot is stored in the wrong place, so it was not opened.', 409);
  const { data, error: signError } = await admin.storage.from('resumes').createSignedUrl(path, 120);
  if (signError || !data?.signedUrl) throw new OwnerError('The screenshot could not be opened. It may have been deleted.', 502);
  return { url: data.signedUrl };
});
