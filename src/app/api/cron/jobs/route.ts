import { NextResponse } from 'next/server';
import { cronAuthError } from '@/lib/apply/cron-auth';
import { runJobsTick } from '@/lib/jobs/tick';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Finds jobs, matches them and writes emails. Safe to call as often as you like: each call does what is due. */
export async function GET(req: Request) {
  const refused = cronAuthError(req);
  if (refused) return refused;
  try {
    return NextResponse.json(await runJobsTick(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[jobs] tick failed:', (e as Error).message);
    return NextResponse.json({ error: 'The job run failed. The next run will try again.' }, { status: 500 });
  }
}
