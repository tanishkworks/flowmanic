import { NextResponse } from 'next/server';
import { applicationsOpen } from '@/config/brand';
import { jsonError } from '@/lib/http';
import { getRemainingWeeklySlots } from '@/lib/payments/fulfillment';

export const dynamic = 'force-dynamic';

export async function GET() {
  // The number is about the matched jobs plans, so there is nothing to answer until they are on sale
  if (!applicationsOpen) return jsonError(404, 'Not found.');
  const slots = await getRemainingWeeklySlots();
  return NextResponse.json(slots, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
