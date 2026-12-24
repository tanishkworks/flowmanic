import { after, NextResponse } from 'next/server';
import { alertTeam } from '@/lib/alerts';
import { createServerSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Queues a free audit for the signed-in customer and tells the team about it. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.json({ error: 'Accounts are not set up yet.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });

  const resumePath = text(body.resume_path, 500);
  if (!resumePath.startsWith(`${user.id}/uploads/`)) {
    return NextResponse.json({ error: 'Please upload your resume again.' }, { status: 400 });
  }

  const intake = {
    full_name: text(body.full_name),
    email: user.email || '',
    whatsapp_number: text(body.whatsapp_number, 30),
    target_role: text(body.target_role),
    experience_level: text(body.experience_level, 50),
    notes: text(body.notes, 2000),
    resume_path: resumePath,
  };

  const { error } = await supabase.from('service_fulfillments').insert({
    user_id: user.id,
    service_type: 'free_audit',
    status: 'submitted',
    applications_target: 0,
    applications_completed: 0,
    intake_data: intake,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  after(() =>
    alertTeam(`New free audit: ${intake.full_name || intake.email}`, [
      `Role: ${intake.target_role}`,
      `Experience: ${intake.experience_level}`,
      `Email: ${intake.email}`,
      `WhatsApp: ${intake.whatsapp_number}`,
      'Promised within 24 hours. Open /admin to deliver it.',
    ]),
  );
  return NextResponse.json({ ok: true }, { status: 201 });
}
