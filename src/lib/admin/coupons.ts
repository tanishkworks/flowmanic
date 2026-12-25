import { planMap } from '@/config/brand';

export interface CouponRow {
  code: string;
  discount_inr: number;
  discount_percent: number | null;
  min_order_inr: number;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}
type Discount = Pick<CouponRow, 'discount_inr' | 'discount_percent' | 'min_order_inr'>;

/** What checkout charges with this code. Same sums as api/payments/create-order. Null when the plan costs less than the code needs. */
export function priceWith(price: number, c: Discount): number | null {
  if (price < (c.min_order_inr || 0)) return null;
  let discount = c.discount_inr || 0;
  if (c.discount_percent) discount = Math.max(discount, Math.round((price * c.discount_percent) / 100));
  return Math.max(1, price - discount);
}
export const underHalf = (price: number, after: number) => after < price / 2;

export type CouponState = 'on' | 'off' | 'expired' | 'used up';
export function couponState(c: Pick<CouponRow, 'is_active' | 'expires_at' | 'max_uses' | 'used_count'>, now = Date.now()): CouponState {
  if (c.expires_at && new Date(c.expires_at).getTime() <= now) return 'expired';
  if (c.max_uses != null && c.used_count >= c.max_uses) return 'used up';
  return c.is_active ? 'on' : 'off';
}

const REWRITE = planMap.resume_remake.priceInr;
export const COUPON_LIMITS = {
  percent: 90,
  rupees: Math.floor(REWRITE * 0.9),
  uses: 10_000,
  minOrder: Math.max(...Object.values(planMap).map((p) => p.priceInr)),
} as const;

export const cleanCode = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : '');
export const isCode = (code: string) => /^[A-Z0-9]{3,20}$/.test(code);

/** A whole number, null for an empty box, NaN for anything else. */
function whole(v: unknown): number | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  return /^\d{1,7}$/.test(s) ? Number(s) : NaN;
}

/** The last moment of a YYYY-MM-DD day in India. Null when there is no such day. */
export function endOfDayIndia(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const asUtc = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(asUtc.getTime()) || asUtc.toISOString().slice(0, 10) !== day) return null;
  return new Date(`${day}T23:59:59.999+05:30`).toISOString();
}

export type NewCoupon = Omit<CouponRow, 'used_count' | 'is_active' | 'created_at'>;

/** Checks everything the form sends. The messages are for the owner to read. */
export function readCoupon(body: Record<string, unknown>, now = Date.now()): { coupon: NewCoupon } | { error: string } {
  const code = cleanCode(body.code);
  if (!isCode(code)) return { error: 'The code needs 3 to 20 letters and numbers, with no spaces.' };

  if (body.kind !== 'rupees' && body.kind !== 'percent') return { error: 'Choose rupees off or percent off.' };
  const amount = whole(body.amount);
  const most = COUPON_LIMITS[body.kind];
  if (amount == null || !(amount >= 1 && amount <= most)) {
    return { error: body.kind === 'percent' ? `Percent off must be a whole number from 1 to ${most}.` : `Rupees off must be a whole number from 1 to ${most}.` };
  }

  const min = whole(body.min_order) ?? 0;
  if (!(min >= 0 && min <= COUPON_LIMITS.minOrder)) {
    return { error: `The smallest order must be a whole number up to ${COUPON_LIMITS.minOrder}, the price of your most expensive plan.` };
  }
  const uses = whole(body.max_uses);
  if (uses != null && !(uses >= 1 && uses <= COUPON_LIMITS.uses)) {
    return { error: `Number of uses must be a whole number from 1 to ${COUPON_LIMITS.uses}. Leave it empty for no limit.` };
  }

  let expires: string | null = null;
  if (body.ends != null && body.ends !== '') {
    expires = endOfDayIndia(String(body.ends));
    if (!expires) return { error: 'That end date does not exist. Choose another day.' };
    const ms = new Date(expires).getTime() - now;
    if (ms <= 0) return { error: 'The end date has already passed. Choose today or a later day.' };
    if (ms > 2 * 366 * 86_400_000) return { error: 'Choose an end date within the next two years.' };
  }

  return {
    coupon: {
      code,
      discount_inr: body.kind === 'rupees' ? amount : 0,
      discount_percent: body.kind === 'percent' ? amount : null,
      min_order_inr: min,
      max_uses: uses,
      expires_at: expires,
    },
  };
}
