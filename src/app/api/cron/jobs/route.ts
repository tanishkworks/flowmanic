import { NextResponse } from 'next/server';
import { runJobsTick } from '@/lib/jobs/tick';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Finds jobs, matches them and writes emails. Safe to call as often as you like: each call does what is due.
 * vercel.json makes this address private there, so only Vercel's own scheduler can call it.
 */
export async function POST() {
  if (!process.env.VERCEL) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  try {
    return NextResponse.json(await runJobsTick(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    logError('jobs', 'tick failed', e);
    return NextResponse.json({ error: 'The job run failed. The next run will try again.' }, { status: 500 });
  }
}
