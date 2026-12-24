/**
 * Supabase's own link to Vercel fills in the newer names (PUBLISHABLE_KEY, SECRET_KEY). Both sets work.
 * The names are written out in full because Next.js can only copy a public setting into the browser that way.
 */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
/** Server only: always empty in the browser. */
export const supabaseSecretKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
