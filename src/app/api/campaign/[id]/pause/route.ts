import { PortalError, setPaused } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const POST = portalRoute(({ userId, id, body }) => {
  if (typeof body.paused !== 'boolean') throw new PortalError('Choose pause or resume.');
  return setPaused(userId, id, body.paused);
});
