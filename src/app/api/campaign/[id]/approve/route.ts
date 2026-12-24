import { approveResume } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const POST = portalRoute(({ userId, id, body }) => approveResume(userId, id, body.path, body.confirmed), { perMinute: 10 });
