import { NextResponse } from 'next/server';
import { getRemainingWeeklySlots } from '@/lib/payments/fulfillment';

export const dynamic = 'force-dynamic';

export async function GET() {
  const slots = await getRemainingWeeklySlots();
  return NextResponse.json(slots, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
