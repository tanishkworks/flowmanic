import { createHash, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { safeNextPath } from '@/lib/safe-path';
import { createServerSupabase, isSupabaseServerConfigured } from '@/lib/supabase/server';
import { logError } from '@/lib/log';

export const runtime = 'nodejs';

const NONCE = 'fm_google_nonce';
const NEXT = 'fm_google_next';
// Google posts back from its own site, so a stricter SameSite would leave these behind
const cookie = { httpOnly: true, secure: true, sameSite: 'none', path: '/auth/google', maxAge: 1800 } as const;

/** The sign-in page asks for this before it draws Google's button. */
export async function GET(req: Request) {
  const nonce = randomUUID() + randomUUID();
  const res = NextResponse.json({ nonce: createHash('sha256').update(nonce).digest('hex') }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(NONCE, nonce, cookie);
  res.cookies.set(NEXT, safeNextPath(new URL(req.url).searchParams.get('next')), cookie);
  return res;
}

/** Google sends the visitor back here with a signed token. Supabase checks the token and the nonce inside it. */
export async function POST(req: Request) {
  const { origin } = new URL(req.url);
  const jar = await cookies();
  const next = safeNextPath(jar.get(NEXT)?.value ?? null);
  const nonce = jar.get(NONCE)?.value;
  const csrfCookie = jar.get('g_csrf_token')?.value;
  // Without accounts or without both cookies the answer is already no, so the form is not read
  const form = isSupabaseServerConfigured() && nonce && csrfCookie ? await req.formData().catch(() => null) : null;
  const token = form?.get('credential');
  const csrf = form?.get('g_csrf_token');

  let why = 'accounts are not set up, or the form or its cookies were missing';
  if (typeof token === 'string' && typeof csrf === 'string' && csrf && csrf === csrfCookie && nonce) {
    const supabase = await createServerSupabase();
    const res = await supabase?.auth.signInWithIdToken({ provider: 'google', token, nonce });
    why = res ? (res.error?.message ?? '') : 'accounts are not set up';
  }
  if (why) logError('google', 'sign-in failed', why);

  // 303 turns Google's POST into a normal page visit
  const to = NextResponse.redirect(`${origin}${why ? `/login?error=google&next=${encodeURIComponent(next)}` : next}`, 303);
  to.cookies.set(NONCE, '', { ...cookie, maxAge: 0 });
  to.cookies.set(NEXT, '', { ...cookie, maxAge: 0 });
  return to;
}
