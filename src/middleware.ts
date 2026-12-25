import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { adminConfigured, isAuthorizedAdmin } from '@/lib/auth';
import { isCareersMode } from '@/config/siteMode';
import { cookieOptions, supabasePublicKey, supabaseUrl } from '@/lib/supabase/env';
import { databaseFetch } from '@/lib/timeout';

const LEGACY_AGENCY_PATHS = [
  '/services',
  '/how-it-works',
  '/pricing',
  '/integrations',
  '/team',
];

function isLegacyAgencyPath(pathname: string): boolean {
  return LEGACY_AGENCY_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const needsSignIn = (path: string) => path === '/dashboard' || path === '/admin' || (path.startsWith('/admin/') && path !== '/admin/locked');

/**
 * Renews the customer's login and saves it back to their browser. Pages rendered on the server
 * cannot save cookies themselves, so without this people get signed out after about an hour.
 */
async function refreshSession(req: NextRequest): Promise<NextResponse> {
  let res = NextResponse.next({ request: req });
  if (!supabaseUrl || !supabasePublicKey) return res;

  const supabase = createServerClient(supabaseUrl, supabasePublicKey, {
    cookieOptions,
    global: { fetch: databaseFetch },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(toSet) {
        for (const { name, value } of toSet) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of toSet) res.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getUser();
  return res;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // In careers mode, hide all legacy agency routes cleanly by redirecting to /
  if (isCareersMode() && isLegacyAgencyPath(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url, 307);
  }

  // The 24-hour check was replaced by the instant one
  if (pathname === '/audit') {
    const url = req.nextUrl.clone();
    url.pathname = '/resume-check';
    url.search = '';
    return NextResponse.redirect(url, 308);
  }

  // Legacy /admin/leads remains guarded by HTTP Basic Auth
  if (pathname.startsWith('/admin/leads')) {
    if (isCareersMode()) {
      const url = req.nextUrl.clone();
      url.pathname = '/admin';
      url.search = '';
      return NextResponse.redirect(url, 307);
    }
    if (!adminConfigured()) return new NextResponse('Not found', { status: 404 });
    if (isAuthorizedAdmin(req.headers.get('authorization'))) return NextResponse.next();
    return new NextResponse('Authentication required', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="Flowmanic admin", charset="UTF-8"', 'Cache-Control': 'no-store' },
    });
  }

  // Without a sign-in cookie there is nobody to look up. The pages still check who it is themselves.
  if (supabaseUrl && needsSignIn(pathname) && !req.cookies.getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url, 307);
  }

  return refreshSession(req);
}

export const config = {
  matcher: [
    '/services/:path*',
    '/how-it-works/:path*',
    '/pricing/:path*',
    '/integrations/:path*',
    '/team/:path*',
    '/audit',
    '/admin/:path*',
    '/dashboard/:path*',
    '/checkout/:path*',
    '/api/admin/:path*',
    '/api/orders/:path*',
    '/api/payments/create-order',
    '/api/payments/submit-proof',
    '/api/payments/razorpay/:path*',
    '/api/campaign/:path*',
    '/api/gmail/:path*',
  ],
};
