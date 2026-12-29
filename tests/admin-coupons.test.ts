import assert from 'node:assert/strict';
import { test } from 'node:test';
import { couponState, endOfDayIndia, priceWith, readCoupon, underHalf } from '../src/lib/admin/coupons';

const now = Date.parse('2026-12-25T10:00:00Z');
const ok = { code: ' diwali20 ', kind: 'percent', amount: '20' };
const error = (extra: object) => {
  const r = readCoupon({ ...ok, ...extra }, now);
  return 'error' in r ? r.error : '';
};

test('the price uses the bigger discount and never goes under 1 rupee', () => {
  const c = { discount_inr: 0, discount_percent: null, min_order_inr: 0 };
  assert.equal(priceWith(499, { ...c, discount_inr: 100 }), 399);
  assert.equal(priceWith(499, { ...c, discount_percent: 20 }), 399);
  assert.equal(priceWith(499, { ...c, discount_inr: 50, discount_percent: 50 }), 249);
  assert.equal(priceWith(499, { ...c, discount_inr: 300, discount_percent: 50 }), 199);
  assert.equal(priceWith(199, { ...c, discount_inr: 449 }), 1);
  assert.equal(priceWith(199, { ...c, discount_inr: 10, min_order_inr: 499 }), null);
  assert.equal(underHalf(499, 249), true);
  assert.equal(underHalf(499, 250), false);
});

test('a good code is stored in capitals with one kind of discount', () => {
  assert.deepEqual(readCoupon({ ...ok, ends: '2026-12-25', max_uses: '50', min_order: 499 }, now), {
    coupon: { code: 'DIWALI20', discount_inr: 0, discount_percent: 20, min_order_inr: 499, max_uses: 50, expires_at: '2026-12-25T18:29:59.999Z' },
  });
  assert.deepEqual(readCoupon({ code: 'ABC', kind: 'rupees', amount: 100 }, now), {
    coupon: { code: 'ABC', discount_inr: 100, discount_percent: null, min_order_inr: 0, max_uses: null, expires_at: null },
  });
});

test('bad values are refused', () => {
  for (const code of ['AB', 'A'.repeat(21), 'A B C', 'ABC-1', 'दिवाली', 5]) assert.match(error({ code }), /3 to 20/);
  for (const amount of ['', '0', '91', '-5', '1.5', '1e1', 'abc', null]) assert.match(error({ amount }), /Percent off/);
  assert.match(error({ kind: 'rupees', amount: '450' }), /1 to 449/);
  assert.match(error({ kind: 'both' }), /Choose rupees/);
  assert.match(error({ max_uses: '0' }), /uses/);
  assert.match(error({ min_order: '1500' }), /smallest order/);
  assert.match(error({ ends: '2026-12-24' }), /passed/);
  assert.match(error({ ends: '2027-02-30' }), /does not exist/);
  assert.match(error({ ends: '2030-01-01' }), /two years/);
  assert.equal(endOfDayIndia('tomorrow'), null);
});

test('the state of a code', () => {
  const c = { is_active: true, expires_at: null, max_uses: null, used_count: 3 };
  assert.equal(couponState(c, now), 'on');
  assert.equal(couponState({ ...c, is_active: false }, now), 'off');
  assert.equal(couponState({ ...c, max_uses: 3 }, now), 'used up');
  assert.equal(couponState({ ...c, max_uses: 3, expires_at: '2026-12-25T09:00:00Z' }, now), 'expired');
});
