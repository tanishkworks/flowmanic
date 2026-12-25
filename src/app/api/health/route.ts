import { within } from '@/lib/timeout';
import { logError } from '@/lib/log';
import { createAdminSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** For an uptime checker. ?strict=1 answers 503 when the database is down. The answer is kept for 10 seconds, so nobody can use it to tire the database. */
export async function GET(req: Request) {
  const started = Date.now();
  let database = 'not-configured';
  const admin = createAdminSupabase();
  if (admin) {
    try {
      const { error } = await within(3_000, 'The database', admin.from('plans').select('slug').limit(1).retry(false));
      if (error) throw error;
      database = 'ok';
    } catch (e) {
      database = 'down';
      logError('health', 'database check failed', e);
    }
  }
  const down = database === 'down';
  const strict = new URL(req.url).searchParams.get('strict') === '1';
  return Response.json(
    { status: down ? 'degraded' : 'ok', database, databaseMs: Date.now() - started },
    { status: down && strict ? 503 : 200, headers: { 'Cache-Control': 'public, max-age=0, s-maxage=10' } },
  );
}
