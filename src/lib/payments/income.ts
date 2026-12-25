import type { OrderRow } from '@/lib/supabase/types';

/** Orders placed to try the site. No money moved, so they never count as income. */
const TRIAL_ORDERS: readonly string[] = ['4566f0c5-5a2e-4b10-83e6-597c0e70028f', '1743bb66-9acb-4590-a62a-1f933790dd6b'];

export const isTrialOrder = (o: Pick<OrderRow, 'id' | 'payment_provider'>): boolean =>
  o.payment_provider === 'razorpay_test' || TRIAL_ORDERS.includes(o.id);

/** Money received: paid orders, without trial orders. */
export const incomeInr = (orders: readonly Pick<OrderRow, 'id' | 'payment_provider' | 'status' | 'amount_inr'>[]): number =>
  orders.filter((o) => o.status === 'paid' && !isTrialOrder(o)).reduce((sum, o) => sum + (o.amount_inr || 0), 0);
