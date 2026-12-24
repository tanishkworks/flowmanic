import { markReplyRead } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const POST = portalRoute(({ userId, id }) => markReplyRead(userId, id));
