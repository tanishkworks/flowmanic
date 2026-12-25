/**
 * Supabase's own link to Vercel fills in the newer names (PUBLISHABLE_KEY, SECRET_KEY). Both sets work.
 * The names are written out in full because Next.js can only copy a public setting into the browser that way.
 */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
/** Server only: always empty in the browser. */
export const supabaseSecretKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

/**
 * The sign-in cookie travels only over https. Pages in the browser have to read it to upload files,
 * so it cannot be HttpOnly. The page rules in next.config.ts keep outside scripts away from it.
 */
export const cookieOptions = { secure: process.env.NODE_ENV === 'production', sameSite: 'lax' } as const;
