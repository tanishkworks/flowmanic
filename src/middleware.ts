import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { adminConfigured, isAuthorizedAdmin } from '@/lib/auth';
import { isCareersMode } from '@/config/siteMode';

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

/**
 * Renews the customer's login and saves it back to their browser. Pages rendered on the server
 * cannot save cookies themselves, so without this people get signed out after about an hour.
 */
async function refreshSession(req: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let res = NextResponse.next({ request: req });
  if (!url || !anonKey) return res;

  const supabase = createServerClient(url, anonKey, {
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
  if (isCareersMode() && pathname === '/audit') {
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
    '/api/audit/:path*',
    '/api/admin/:path*',
    '/api/payments/create-order',
    '/api/payments/submit-proof',
    '/api/payments/razorpay/:path*',
    '/api/campaign/:path*',
    '/api/gmail/:path*',
  ],
};
