import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLinkedIn, needsLinkedIn } from '../src/lib/admin/rewrites';
import { companyEmailsOpen, isPlanOpen, LAUNCH, mainPlan, planMap } from '../src/config/brand';
import { readyEmail } from '../src/lib/customer-mail';
import { launchPrice, priceAfter } from '../src/lib/payments/launch';
import { offerEnded } from '../src/lib/payments/orders';
import { fakeSupabase } from './fake-supabase';

const paid = (n: number, x: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({ id: `p${i}${JSON.stringify(x)}`, plan_slug: LAUNCH.plan, status: 'paid', payment_provider: 'upi_verified', ...x }));

test('the first 50 buyers pay 999, and the next one pays 1,499', () => {
  assert.deepEqual(priceAfter(0), { price: 999, left: 50 });
  assert.deepEqual(priceAfter(49), { price: 999, left: 1 });
  assert.deepEqual(priceAfter(50), { price: 1499, left: 0 });
  assert.deepEqual(priceAfter(73), { price: 1499, left: 0 });
});

test('only real paid orders of this plan take a place', async () => {
  const orders = [
    ...paid(3),
    ...paid(4, { status: 'created' }),
    ...paid(4, { status: 'pending_verification' }),
    ...paid(4, { status: 'refunded' }),
    ...paid(4, { payment_provider: 'razorpay_test' }),
    ...paid(4, { plan_slug: 'resume_remake' }),
  ];
  assert.deepEqual(await launchPrice(fakeSupabase({ orders }).db), { price: 999, left: 47 });
  assert.equal((await launchPrice(fakeSupabase({ orders: paid(50) }).db))?.price, 1499);
});

test('without a count there is no price', async () => {
  const { db, fail } = fakeSupabase({ orders: [] });
  fail.next = 'orders.select';
  assert.equal(await launchPrice(db), null);
  assert.equal(await launchPrice(null), null);
});

test('an unpaid order keeps the first price for one day only', () => {
  const o = { status: 'created' as const, created_at: '2026-12-29T00:00:00Z', coupon_code: null };
  const later = Date.parse('2026-12-30T00:00:01Z');
  assert.equal(offerEnded({ ...o, plan_slug: LAUNCH.plan }, later), true);
  assert.equal(offerEnded({ ...o, plan_slug: LAUNCH.plan }, later - 2000), false);
  assert.equal(offerEnded({ ...o, plan_slug: 'resume_remake' }, later), false);
});

test('only the new plan is sold, and companies are not emailed', () => {
  assert.equal(mainPlan.slug, LAUNCH.plan);
  assert.deepEqual(Object.values(planMap).filter(isPlanOpen).map((p) => p.slug), ['free_audit', LAUNCH.plan]);
  assert.equal(companyEmailsOpen, false);
});

test('the plan with LinkedIn cannot be finished without both texts', () => {
  const f = (audit_notes: object | null, service_type = 'interview_bundle') => needsLinkedIn({ service_type, audit_notes } as Parameters<typeof needsLinkedIn>[0]);
  assert.equal(f(null), true);
  assert.equal(f({ linkedin_headline: 'a' }), true);
  assert.equal(f({ linkedin_headline: 'a', linkedin_about: 'b' }), false);
  assert.equal(f(null, 'resume_remake'), false);
  assert.deepEqual(checkLinkedIn({ headline: ' a ', about: 'b\n\nc ' }).value, { linkedin_headline: 'a', linkedin_about: 'b\n\nc' });
  for (const bad of [null, { headline: 'a' }, { headline: 'a'.repeat(221), about: '' }, { headline: '', about: 'a'.repeat(2601) }]) assert.ok(checkLinkedIn(bad).problem);
  assert.match(readyEmail(true)[1].join('\n'), /LinkedIn[\s\S]*approve/);
  assert.doesNotMatch(readyEmail()[1].join('\n'), /LinkedIn/);
});
