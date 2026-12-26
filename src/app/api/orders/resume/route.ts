import { after, NextResponse } from 'next/server';
import { isCustomerFile } from '@/lib/admin/rewrites';
import { brand } from '@/config/brand';
import { alertTeam } from '@/lib/alerts';
import { attachResume } from '@/lib/payments/orders';
import { createAdminSupabase, createServerSupabase } from '@/lib/supabase/server';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

/** A customer uploaded a resume in the dashboard. Puts it on their unfinished rewrites and tells the team. */
export async function POST(req: Request) {
  try {
    // Who is asking comes first, so nothing a stranger sends is read
    const supabase = await createServerSupabase();
    const admin = createAdminSupabase();
    if (!supabase || !admin) return NextResponse.json({ error: 'Accounts are not set up yet.' }, { status: 503 });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });

    const body = (await req.json().catch(() => ({}))) as { resume_path?: unknown };
    const path = body.resume_path;
    if (!isCustomerFile(user.id, path) || !path.startsWith(`${user.id}/uploads/`)) {
      return NextResponse.json({ error: 'Please upload your resume again, as a PDF or Word file.' }, { status: 400 });
    }

    const { data: file } = await admin.storage.from('resumes').exists(path);
    if (!file) return NextResponse.json({ error: 'Your resume did not arrive. Please upload it again.' }, { status: 400 });

    const reached = await attachResume(admin, user.id, path);
    // Only paid work sends an alert, so an account that has bought nothing cannot flood the team
    if (reached.length) {
      after(() =>
        alertTeam(reached.some((r) => r.first) ? 'A resume arrived for a paid order' : 'A customer sent a newer resume', [
          ...reached.map((r) => `Order: ${r.orderId.slice(0, 8)}${r.first ? `. The ${brand.remakeTurnaroundHours} hours start now.` : ''}`),
          `Customer: ${user.email || user.id}`,
          'Open it in /admin/rewrites.',
        ]),
      );
    }
    return NextResponse.json({ ok: true, received: true });
  } catch (e) {
    logError('orders', 'resume not attached', e);
    return NextResponse.json({ error: 'Your resume was uploaded, but it did not reach your order. Please save again.' }, { status: 500 });
  }
}
