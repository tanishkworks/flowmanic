import { portalRoute } from '@/app/api/campaign/_lib';
import { readResumes } from '@/lib/apply/campaign';

export const runtime = 'nodejs';
export const GET = portalRoute(({ userId, isAdmin, id }) => readResumes(userId, isAdmin, id), { perMinute: 20 });
