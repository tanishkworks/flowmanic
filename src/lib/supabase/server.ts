import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { databaseFetch } from '@/lib/timeout';
import { cookieOptions, supabasePublicKey, supabaseSecretKey, supabaseUrl } from './env';

export function isSupabaseServerConfigured(): boolean {
  return Boolean(supabaseUrl && supabasePublicKey);
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseSecretKey());
}

export async function createServerSupabase() {
  if (!isSupabaseServerConfigured()) return null;

  const cookieStore = await cookies();
  return createServerClient(supabaseUrl, supabasePublicKey, {
    cookieOptions,
    global: { fetch: databaseFetch },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component where setting cookies is disallowed.
        }
      },
    },
  });
}

/**
 * Service-role client strictly for server-side route handlers (payment webhooks,
 * authoritative order creation, and verified admin fulfillment operations).
 * Never import this in client components.
 */
export function createAdminSupabase() {
  const serviceKey = supabaseSecretKey();
  if (!supabaseUrl || !serviceKey) return null;

  return createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: databaseFetch },
  });
}
