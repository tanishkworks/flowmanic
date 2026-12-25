import { toCsv } from '@/components/admin/ui';
import { exportRows, stamp } from '@/lib/admin/orders';
import { ownerRoute } from '@/lib/admin/owner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Every order as a spreadsheet. */
export const GET = ownerRoute(async ({ admin }) => {
  const csv = toCsv(await exportRows(admin));
  // The mark in front tells Excel that the names are UTF-8
  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="flowmanic-orders-${stamp(new Date().toISOString()).slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
