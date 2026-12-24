import { NextResponse } from 'next/server';
import { brand } from '@/config/brand';
import { isGmailConfigured } from '@/lib/gmail/connection';
import { OAUTH_COOKIE, oauthCookieOptions, startOAuth } from '@/lib/gmail/oauth';
import { jsonError } from '@/lib/http';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { isSupabaseAdminConfigured } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Opens Google's permission page. Use a plain link to this address, not a prefetching one. */
export async function GET() {
  if (!isGmailConfigured() || !isSupabaseAdminConfigured()) {
    return jsonError(503, 'Connecting Gmail is not open yet. Please check back soon.');
  }
  const { user } = await getCurrentUserAndProfile();
  if (!user) return NextResponse.redirect(`${brand.url.replace(/\/$/, '')}/login?next=/dashboard`, 303);

  const { url, cookie } = startOAuth(user.id, user.email);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(OAUTH_COOKIE, cookie, oauthCookieOptions());
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
