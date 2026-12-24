import { markApplied, PortalError, readMatch, setOutcome, skipMatch, unskipMatch } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const GET = portalRoute(({ userId, id }) => readMatch(userId, id));
export const POST = portalRoute(({ userId, id, body }) => {
  switch (body.action) {
    case 'skip':
      return skipMatch(userId, id);
    case 'unskip':
      return unskipMatch(userId, id);
    case 'applied':
      return markApplied(userId, id);
    case 'outcome':
      return setOutcome(userId, id, body.outcome);
    default:
      throw new PortalError('Unknown action.');
  }
});
