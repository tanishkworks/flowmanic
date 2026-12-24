import { resumeDownloadUrl, setResume } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';

/** Opens the exact file that will be attached. A plain link works on phones where pop-ups are blocked. */
export const GET = portalRoute(
  async ({ userId, id }) =>
    new Response(null, { status: 302, headers: { Location: await resumeDownloadUrl(userId, id), 'Cache-Control': 'no-store' } }),
);
export const POST = portalRoute(({ userId, id, body }) => setResume(userId, id, body.path));
