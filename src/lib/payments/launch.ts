import type { SupabaseClient } from '@supabase/supabase-js';
import { LAUNCH } from '@/config/brand';
import { logError } from '@/lib/log';
import { isTrialOrder } from '@/lib/payments/income';
import type { OrderRow } from '@/lib/supabase/types';

export interface LaunchPrice {
  price: number;
  /** Places left at the first price. */
  left: number;
}

export const priceAfter = (paidBuyers: number): LaunchPrice => {
  const left = Math.max(0, LAUNCH.buyers - paidBuyers);
  return { price: left ? LAUNCH.price : LAUNCH.after, left };
};

/**
 * Today's price of the main plan. Only orders we were really paid for take a place, so the number on the site is true
 * and the price goes up by itself. Null when the orders cannot be read: then nobody may order, because the price is not known.
 */
export async function launchPrice(admin: SupabaseClient | null): Promise<LaunchPrice | null> {
  if (!admin) return null;
  try {
    const { data, error } = await admin.from('orders').select('id,payment_provider').eq('plan_slug', LAUNCH.plan).eq('status', 'paid').range(0, 999);
    if (error) throw new Error(error.message);
    return priceAfter(((data ?? []) as Pick<OrderRow, 'id' | 'payment_provider'>[]).filter((o) => !isTrialOrder(o)).length);
  } catch (e) {
    logError('launch', 'buyers not counted', e);
    return null;
  }
}
