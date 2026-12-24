import { exportCsv } from '@/lib/apply/campaign';
import { portalRoute } from '../../_lib';

export const runtime = 'nodejs';
export const GET = portalRoute(
  async ({ userId, id }) =>
    new Response(await exportCsv(userId, id), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="my-applications.csv"',
        'Cache-Control': 'no-store',
      },
    }),
);
