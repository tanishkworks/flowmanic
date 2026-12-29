import { OwnerError, ownerRoute } from '@/lib/admin/owner';
import { PortalError } from '@/lib/apply/campaign';
import { deskAction } from '@/lib/apply/desk';

export const runtime = 'nodejs';

/** Marks one job: we applied for the customer, or we leave it to them. */
export const POST = ownerRoute(async ({ admin, body }) => {
  try {
    await deskAction(admin, body.id, body.action);
  } catch (e) {
    if (e instanceof PortalError) throw new OwnerError(e.message, e.status);
    throw e;
  }
  return {};
});
