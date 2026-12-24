export type SiteMode = 'careers' | 'agency';

/**
 * Single centralized switch between the Resume Remake & Automated Job Application platform
 * ('careers') and the legacy Flowmanic B2B AI automation agency site ('agency').
 *
 * Set SITE_MODE to 'agency' (or set NEXT_PUBLIC_SITE_MODE=agency at build time) to restore
 * the original agency pages without losing any legacy code.
 */
const envMode = process.env.NEXT_PUBLIC_SITE_MODE;

export const SITE_MODE: SiteMode = envMode === 'agency' ? 'agency' : 'careers';

/** False until the database is connected. Links to accounts stay hidden until then. */
export const accountsOpen = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export function isCareersMode(): boolean {
  return SITE_MODE === 'careers';
}

export function isAgencyMode(): boolean {
  return SITE_MODE === 'agency';
}
