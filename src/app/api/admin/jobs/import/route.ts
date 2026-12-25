import { NextResponse } from 'next/server';
import { isOwner } from '@/lib/admin/owner';
import { importJobs, MAX_CSV_CHARS } from '@/lib/jobs/import';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user) return NextResponse.json({ error: 'Please log in first.' }, { status: 401 });
  if (!user || !isOwner({ user, profile })) return NextResponse.json({ error: 'Only admins can import jobs.' }, { status: 403 });
  if (Number(req.headers.get('content-length') || 0) > MAX_CSV_CHARS * 4) return NextResponse.json({ error: 'This file is too large.' }, { status: 413 });

  const body = (await req.json().catch(() => null)) as { csv?: unknown } | null;
  if (typeof body?.csv !== 'string' || !body.csv.trim()) return NextResponse.json({ error: 'Please add a CSV file.' }, { status: 400 });
  const db = createAdminSupabase();
  if (!db) return NextResponse.json({ error: 'The database is not set up.' }, { status: 503 });
  try {
    const { error, ...result } = await importJobs(db, body.csv);
    return error ? NextResponse.json({ error, ...result }, { status: 400 }) : NextResponse.json(result);
  } catch (e) {
    logError('jobs', 'import failed', e);
    return NextResponse.json({ error: 'The import failed. Please try again. Jobs that were already saved will not be added twice.' }, { status: 500 });
  }
}
