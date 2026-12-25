import { NextResponse } from 'next/server';
import { isOwner } from '@/lib/admin/owner';
import { emailCustomer, readyEmail } from '@/lib/customer-mail';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Marks a rewrite as done and tells the customer. Pressing it twice sends one email. */
export async function POST(req: Request) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !isOwner({ user, profile })) return NextResponse.json({ error: 'Only the team can do this.' }, { status: 403 });
  const admin = createAdminSupabase();
  if (!admin) return NextResponse.json({ error: 'The database is not connected.' }, { status: 503 });

  const id = String(((await req.json().catch(() => ({}))) as { id?: unknown }).id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Unknown request.' }, { status: 400 });

  const { data: done, error } = await admin
    .from('service_fulfillments')
    .update({ status: 'completed' })
    .eq('id', id)
    .neq('status', 'completed')
    .not('delivered_resume_path', 'is', null)
    .select('*')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!done) return NextResponse.json({ error: 'Upload the rewritten PDF first. If this was already done, refresh the page.' }, { status: 409 });

  const { data: customer } = await admin.from('profiles').select('email').eq('id', done.user_id).maybeSingle();
  const [subject, lines] = readyEmail();
  return NextResponse.json({ ok: true, fulfillment: done, emailed: await emailCustomer(customer?.email, subject, lines) });
}
