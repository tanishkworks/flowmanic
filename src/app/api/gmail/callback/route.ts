import { NextResponse, type NextRequest } from 'next/server';
import { isGmailConfigured, saveConnection } from '@/lib/gmail/connection';
import { OAUTH_COOKIE, checkOAuthState, dashboardUrl, exchangeCode, oauthCookieOptions } from '@/lib/gmail/oauth';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';
import { logError, logWarn } from '@/lib/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function finish(req: NextRequest): Promise<'connected' | 'denied' | 'error'> {
  const db = createAdminSupabase();
  const { user } = await getCurrentUserAndProfile();
  if (!user || !db || !isGmailConfigured()) return 'error';

  const params = req.nextUrl.searchParams;
  // The state is checked before anything else in the address is believed
  const verifier = checkOAuthState(req.cookies.get(OAUTH_COOKIE)?.value, params.get('state'), user.id);
  if (!verifier) return 'error';
  if (params.get('error')) return params.get('error') === 'access_denied' ? 'denied' : 'error';
  const code = params.get('code');
  if (!code) return 'error';

  const grant = await exchangeCode(code, verifier);
  if (!grant.ok) {
    logWarn('gmail', 'not connected', grant.detail);
    return grant.reason === 'no_send_permission' ? 'denied' : 'error';
  }
  await saveConnection(db, user.id, grant);
  return 'connected';
}

/** Google sends the customer back here. */
export async function GET(req: NextRequest) {
  const result = await finish(req).catch((e: Error) => {
    logError('gmail', 'callback failed', e);
    return 'error' as const;
  });
  const res = NextResponse.redirect(dashboardUrl(result), 303);
  res.cookies.set(OAUTH_COOKIE, '', { ...oauthCookieOptions(), maxAge: 0 });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
