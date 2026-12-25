import { cleanCode, couponState, isCode, readCoupon, type CouponRow } from '@/lib/admin/coupons';
import { OwnerError, ownerRoute } from '@/lib/admin/owner';

export const runtime = 'nodejs';

/** Makes a new code. It works at checkout at once. */
export const POST = ownerRoute(async ({ admin, body }) => {
  const read = readCoupon(body);
  if ('error' in read) throw new OwnerError(read.error);
  const { error } = await admin.from('coupons').insert({ ...read.coupon, is_active: true });
  if (error?.code === '23505') throw new OwnerError(`You already have a code called ${read.coupon.code}. Choose another name.`, 409);
  if (error) throw error;
  return { code: read.coupon.code };
});

/** Turns a code on or off. Codes are never deleted, so old orders keep their history. */
export const PATCH = ownerRoute(async ({ admin, body }) => {
  const code = cleanCode(body.code);
  if (!isCode(code) || typeof body.active !== 'boolean') throw new OwnerError('Refresh the page and try again.');
  const { data, error } = await admin.from('coupons').select('*').eq('code', code).maybeSingle();
  if (error) throw error;
  if (!data) throw new OwnerError('This code no longer exists. Refresh the page.', 404);
  const state = couponState(data as CouponRow);
  if (body.active && (state === 'expired' || state === 'used up')) {
    throw new OwnerError(`${code} is ${state}, so turning it on would do nothing. Make a new code instead.`, 409);
  }
  const { error: saveError } = await admin.from('coupons').update({ is_active: body.active }).eq('code', code);
  if (saveError) throw saveError;
  return { active: body.active };
});
