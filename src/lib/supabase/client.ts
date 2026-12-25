'use client';

import { createBrowserClient } from '@supabase/ssr';
import { cookieOptions, supabasePublicKey, supabaseUrl } from './env';

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabasePublicKey);
}

export function createClient() {
  return isSupabaseConfigured() ? createBrowserClient(supabaseUrl, supabasePublicKey, { cookieOptions }) : null;
}
