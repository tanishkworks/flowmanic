import { NextResponse } from 'next/server';
import { safeNextPath } from '@/lib/safe-path';
import { createServerSupabase } from '@/lib/supabase/server';

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get('code');
  const next = safeNextPath(searchParams.get('next'));

  const supabase = code ? await createServerSupabase() : null;
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  // Pressing Cancel at Google comes back as access_denied. A used or expired email link does too, but with its own code.
  const why = searchParams.get('error') && !/otp/.test(searchParams.get('error_code') ?? '') ? 'google' : 'link';
  return NextResponse.redirect(`${origin}/login?error=${why}&next=${encodeURIComponent(next)}`);
}
