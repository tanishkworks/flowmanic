import { savePreferences } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const POST = portalRoute(({ userId, id, body }) => savePreferences(userId, id, body));
