import { NextResponse } from 'next/server';
import { cronAuthError } from '@/lib/apply/cron-auth';
import { runJobsTick } from '@/lib/jobs/tick';
import { logError } from '@/lib/log';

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
    logError('jobs', 'tick failed', e);
    return NextResponse.json({ error: 'The job run failed. The next run will try again.' }, { status: 500 });
  }
}
