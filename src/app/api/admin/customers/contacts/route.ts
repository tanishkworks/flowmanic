import { toCsv } from '@/components/admin/ui';
import { contactRows } from '@/lib/admin/customers';
import { stamp } from '@/lib/admin/orders';
import { ownerRoute } from '@/lib/admin/owner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The people who said we may contact them, as a spreadsheet. */
export const GET = ownerRoute(async ({ admin }) => {
  const csv = toCsv(await contactRows(admin, stamp));
  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="flowmanic-contacts-${stamp(new Date().toISOString()).slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
