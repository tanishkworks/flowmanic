import assert from 'node:assert/strict';
import { test } from 'node:test';
import { incomeInr } from '../src/lib/payments/income';

test('income counts paid orders only, never trial orders', () => {
  const o = (id: string, status: 'paid' | 'refunded' | 'pending_verification', payment_provider = 'manual_upi') => ({ id, status, payment_provider, amount_inr: 499 });
  assert.equal(incomeInr([o('4566f0c5-5a2e-4b10-83e6-597c0e70028f', 'paid')]), 0);
  assert.equal(incomeInr([o('a', 'paid', 'razorpay_test')]), 0);
  assert.equal(incomeInr([o('a', 'paid'), o('b', 'paid', 'razorpay'), o('c', 'refunded'), o('d', 'pending_verification')]), 998);
});
