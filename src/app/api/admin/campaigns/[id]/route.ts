import { portalRoute } from '@/app/api/campaign/_lib';
import { PortalError, restartCampaign, stopCampaign } from '@/lib/apply/campaign';

export const runtime = 'nodejs';
export const POST = portalRoute(
  ({ id, body }) => {
    if (body.action === 'stop') return stopCampaign(id, body.reason);
    if (body.action === 'restart') return restartCampaign(id);
    throw new PortalError('Unknown action.');
  },
  { admin: true },
);
