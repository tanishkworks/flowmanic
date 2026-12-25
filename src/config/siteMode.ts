import { supabasePublicKey, supabaseUrl } from '@/lib/supabase/env';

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

/**
 * The switch that opens the shop to everyone. While false, visitors see "Orders open soon", and only an address in
 * ADMIN_EMAILS can order, with Razorpay's test keys and no real money. Turn it on after a full test order has worked:
 * paid, confirmed by the webhook, delivered in the dashboard.
 */
const OPEN = false;
export const ordersOpen: boolean = OPEN || process.env.NEXT_PUBLIC_ORDERS_OPEN === 'true';

/** Links to accounts stay hidden until the shop is open and the database is connected. */
export const accountsOpen = Boolean(ordersOpen && supabaseUrl && supabasePublicKey);

/** Shows "Continue with Google". Turn it on once Google sign-in is set up in Supabase and has been tried on the live site. */
export const googleSignIn = false;
/** Public by design: Google shows it to every visitor. Its secret is not used and must never be here. */
export const googleClientId = '574308869594-nen6ou88ve0puos4l6tt3v7fav2u6m9e.apps.googleusercontent.com';

export function isCareersMode(): boolean {
  return SITE_MODE === 'careers';
}

export function isAgencyMode(): boolean {
  return SITE_MODE === 'agency';
}
