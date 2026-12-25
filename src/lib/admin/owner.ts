import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cache } from 'react';
import { NextResponse } from 'next/server';
import { redirect } from 'next/navigation';
import { getCurrentUserAndProfile } from '@/lib/supabase/auth-helpers';
import { createAdminSupabase } from '@/lib/supabase/server';
import { logError } from '@/lib/log';

/**
 * The one email address that may open the dashboard, as a SHA-256 hash because this code is public.
 * To change the owner: printf %s 'new@example.com' | sha256sum
 */
const OWNER_EMAIL_HASH = '8d52ea7740ff46f79e89979159e22d410c449d5e41ed8d44743b6a4e9afb5747';

interface Person {
  user: { id: string; email?: string; emailConfirmed?: boolean } | null;
  profile: { role: string } | null;
}

/** Both locks must open: the owner's own confirmed email, and the admin role in the database. */
export function isOwner({ user, profile }: Person, ownerHash = OWNER_EMAIL_HASH): boolean {
  if (!user?.email || !user.emailConfirmed || profile?.role !== 'admin') return false;
  return createHash('sha256').update(user.email.trim().toLowerCase()).digest('hex') === ownerHash;
}

/** Call at the top of every dashboard page. A layout alone does not protect the pages inside it. */
export const requireOwner = cache(async (): Promise<{ admin: SupabaseClient; email: string }> => {
  const who = await getCurrentUserAndProfile();
  if (!who.user) redirect('/login?next=/admin');
  if (!isOwner(who)) redirect('/admin/locked');
  const admin = createAdminSupabase();
  if (!admin) redirect('/admin/locked?why=database');
  return { admin, email: who.user.email! };
});

type OwnerWork = (args: { admin: SupabaseClient; email: string; body: Record<string, unknown>; req: Request }) => Promise<Response | object>;

/** Wraps every dashboard API route: owner check, JSON reading, and one shape for errors. Return an object for { ok: true, ... }. */
export function ownerRoute(work: OwnerWork) {
  return async (req: Request): Promise<Response> => {
    try {
      const who = await getCurrentUserAndProfile();
      if (!isOwner(who)) return NextResponse.json({ error: 'Only the owner can do this. Please sign in again.' }, { status: 403 });
      const admin = createAdminSupabase();
      if (!admin) return NextResponse.json({ error: 'The database is not connected.' }, { status: 503 });
      const raw = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
      const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const out = await work({ admin, email: who.user!.email!, body, req });
      return out instanceof Response ? out : NextResponse.json({ ok: true, ...out });
    } catch (e) {
      if (e instanceof OwnerError) return NextResponse.json({ error: e.message }, { status: e.status });
      logError('admin', 'failed', e);
      return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 });
    }
  };
}

/** An error the owner should read as it is. */
export class OwnerError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
