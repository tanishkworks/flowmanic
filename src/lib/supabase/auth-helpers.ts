import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { createServerSupabase } from './server';
import type { ProfileRow } from './types';

export async function getCurrentUserAndProfile(): Promise<{
  user: { id: string; email?: string; emailConfirmed: boolean } | null;
  profile: ProfileRow | null;
}> {
  const supabase = await createServerSupabase();
  if (!supabase) return { user: null, profile: null };

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  // No answer is not the same as signed out. The page says it did not load instead of asking for a password again.
  if (isAuthRetryableFetchError(authError)) throw new Error(`The sign-in service did not answer: ${authError.message}`);

  if (!user) return { user: null, profile: null };

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw new Error(`The account was not read: ${error.message}`);

  return {
    user: { id: user.id, email: user.email, emailConfirmed: Boolean(user.email_confirmed_at) },
    profile: (profile as ProfileRow) || null,
  };
}
