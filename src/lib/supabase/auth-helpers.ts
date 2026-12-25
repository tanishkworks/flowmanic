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
  } = await supabase.auth.getUser();

  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  return {
    user: { id: user.id, email: user.email, emailConfirmed: Boolean(user.email_confirmed_at) },
    profile: (profile as ProfileRow) || null,
  };
}
