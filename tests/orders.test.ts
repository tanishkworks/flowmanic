import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsResume, promise } from '../src/lib/admin/rewrites';
import { receivedEmail, rejectedEmail } from '../src/lib/customer-mail';
import { attachResume, cleanReference, couponUses, offerEnded, openRewrites, referenceTaken, rewritesFull, submitReference } from '../src/lib/payments/orders';
import { fakeSupabase } from './fake-supabase';

const REF = '412345678911';
const order = (x: Record<string, unknown>) => ({
  id: 'o1', user_id: 'u1', plan_slug: 'resume_remake', amount_inr: 499, payment_provider: 'upi_verified', payment_reference: null, payment_proof_path: null, coupon_code: null, intake_data: {}, status: 'created', created_at: '2026-12-25T00:00:00Z', ...x,
});
const send = (db: any, reference = REF, orderId = 'o1', userId = 'u1') => submitReference(db, { userId, orderId, reference, proofPath: null });

test('a reference is 12 digits, with or without spaces', () => {
  assert.equal(cleanReference('4123 4567 8911'), REF);
  for (const bad of ['41234567891', '4123456789112', 'abc', 412345678911, null]) assert.equal(cleanReference(bad), null);
});

test('sending the same reference again after a lost connection is not an error and is not new', async () => {
  const { db, tables } = fakeSupabase({ orders: [order({})] });
  const first = await send(db);
  assert.ok(first.ok && first.fresh);
  assert.equal(tables.orders[0].status, 'pending_verification');
  const again = await send(db);
  assert.ok(again.ok && !again.fresh);
});

test('a rejected reference can be corrected on the same order, and the screenshot stays', async () => {
  const { db, tables } = fakeSupabase({ orders: [order({ status: 'failed', payment_reference: '412345678900', payment_proof_path: 'u1/payment_proofs/a.png' })] });
  assert.ok((await send(db)).ok);
  assert.deepEqual([tables.orders[0].status, tables.orders[0].payment_reference, tables.orders[0].payment_proof_path], ['pending_verification', REF, 'u1/payment_proofs/a.png']);
});

test('nobody can touch another customer\'s, a paid, a refunded or a Razorpay order', async () => {
  for (const x of [{ user_id: 'u2' }, { status: 'paid' }, { status: 'refunded' }, { payment_provider: 'razorpay' }, { payment_provider: 'razorpay_test', status: 'failed' }]) {
    const { db, tables } = fakeSupabase({ orders: [order(x)] });
    const before = JSON.stringify(tables.orders);
    assert.equal((await send(db)).ok, false, JSON.stringify(x));
    assert.equal(JSON.stringify(tables.orders), before);
  }
});

test('one bank payment pays for one order', async () => {
  const { db } = fakeSupabase({ orders: [order({}), order({ id: 'o2', user_id: 'u2', status: 'paid', payment_reference: REF })] });
  const res = await send(db);
  assert.ok(!res.ok && res.status === 409);
});

test('unfinished rewrites count until delivered, refunds and trials never do', async () => {
  const paid = Array.from({ length: 4 }, (_, i) => order({ id: `p${i}`, status: 'paid' }));
  const work = paid.map((o) => ({ id: `w${o.id}`, order_id: o.id, service_type: 'resume_remake', status: 'submitted' }));
  const { db, tables } = fakeSupabase({
    orders: [...paid, order({ id: 'r', status: 'refunded' }), order({ id: 'c' }), order({ id: 't', status: 'pending_verification', payment_provider: 'razorpay_test' })],
    service_fulfillments: [...work, { id: 'wr', order_id: 'r', service_type: 'resume_remake', status: 'submitted' }, { id: 'fake', order_id: null, service_type: 'resume_remake', status: 'submitted' }],
  });
  assert.equal(await openRewrites(db), 4);
  assert.equal(await rewritesFull(db, 'resume_remake'), false);
  tables.orders.push(order({ id: 'q', status: 'pending_verification' }), order({ id: 'q2', status: 'pending_verification' }));
  assert.equal(await rewritesFull(db, 'resume_remake'), true);
  assert.equal(await rewritesFull(db, 'auto_apply_400'), false);
  tables.service_fulfillments[0].status = 'completed';
  assert.equal(await rewritesFull(db, 'resume_remake'), false);
});

test('a code counts unpaid orders for a day and waiting payments for as long as they wait', async () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const { db } = fakeSupabase({
    orders: [
      order({ coupon_code: 'A' }),
      order({ id: 'old', coupon_code: 'A', created_at: '2026-12-20T00:00:00Z' }),
      order({ id: 'wait', coupon_code: 'A', status: 'pending_verification', created_at: '2026-12-20T00:00:00Z' }),
      order({ id: 'other', coupon_code: 'B' }),
      order({ id: 'paid', coupon_code: 'A', status: 'paid' }),
    ],
  });
  assert.equal(await couponUses(db, 'A', 1, now), 3);
  assert.equal(offerEnded(order({ coupon_code: 'A', created_at: '2026-12-20T00:00:00Z' }) as any, now), true);
  assert.equal(offerEnded(order({ created_at: '2026-12-20T00:00:00Z' }) as any, now), false);
  const failed = fakeSupabase({ orders: [order({ coupon_code: 'A', status: 'failed', created_at: '2026-12-20T00:00:00Z' })] });
  assert.equal(await couponUses(failed.db, 'A', 0, now), 1);
});

test('made-up references stop after four tries', async () => {
  const { db, tables } = fakeSupabase({ orders: [order({ intake_data: { target_role: 'SDE' } })] });
  for (let i = 0; i < 4; i++) {
    assert.ok((await send(db, `41234567890${i}`)).ok);
    tables.orders[0].status = 'failed';
  }
  const res = await send(db);
  assert.ok(!res.ok && res.status === 429);
  assert.equal(tables.orders[0].intake_data.target_role, 'SDE');
});

test('a resume sent between the payment and the work is kept', async () => {
  const { db, tables } = fakeSupabase({ orders: [order({ status: 'paid' })], service_fulfillments: [] });
  await attachResume(db, 'u1', 'u1/uploads/1_a.pdf');
  assert.equal(tables.orders[0].intake_data.resume_path, 'u1/uploads/1_a.pdf');
});

test('a resume sent after paying reaches the work and starts the clock once', async () => {
  const { db, tables } = fakeSupabase({
    orders: [order({ status: 'paid' }), order({ id: 'o2', user_id: 'u2', status: 'paid' })],
    service_fulfillments: [
      { id: 'w1', user_id: 'u1', order_id: 'o1', service_type: 'resume_remake', status: 'submitted', intake_data: { target_role: 'SDE' }, delivered_resume_path: null },
      { id: 'w2', user_id: 'u2', order_id: 'o2', service_type: 'resume_remake', status: 'submitted', intake_data: {}, delivered_resume_path: null },
    ],
  });
  const t = new Date('2026-12-26T00:00:00Z');
  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/1_a.pdf', t), [{ orderId: 'o1', first: true }]);
  assert.deepEqual(tables.service_fulfillments[0].intake_data, { target_role: 'SDE', resume_path: 'u1/uploads/1_a.pdf', resume_received_at: t.toISOString(), resume_told_at: t.toISOString() });
  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/9_z.pdf', new Date('2026-12-26T00:10:00Z')), []);
  assert.deepEqual(tables.service_fulfillments[1].intake_data, {});
  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/9_z.pdf'), []);
  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/2_b.pdf', new Date('2026-12-27T00:00:00Z')), [{ orderId: 'o1', first: false }]);
  assert.equal(tables.service_fulfillments[0].intake_data.resume_received_at, t.toISOString());
});

test('an unpaid order takes the resume without an alert, and delivered work keeps its own', async () => {
  const { db, tables } = fakeSupabase({
    orders: [order({}), order({ id: 'o2', status: 'paid' })],
    service_fulfillments: [{ id: 'w2', user_id: 'u1', order_id: 'o2', service_type: 'resume_remake', status: 'in_progress', intake_data: { resume_path: 'old' }, delivered_resume_path: 'x' }],
  });
  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/1_a.pdf'), []);
  assert.equal(tables.orders[0].intake_data.resume_path, 'u1/uploads/1_a.pdf');
  assert.equal(tables.service_fulfillments[0].intake_data.resume_path, 'old');
});

test('the 48 hours start with whichever came last, the payment or the resume', () => {
  const f = { service_type: 'resume_remake', created_at: '2026-12-20T00:00:00Z', delivered_resume_path: null } as const;
  const paid = { status: 'paid', paid_at: '2026-12-21T00:00:00Z' } as const;
  const got = (resume_received_at: string) => promise({ ...f, intake_data: { resume_path: 'x', resume_received_at } }, paid).from;
  assert.equal(got('2026-12-22T00:00:00Z'), '2026-12-22T00:00:00Z');
  assert.equal(got('2026-12-20T12:00:00Z'), paid.paid_at);
  assert.equal(got('nonsense'), paid.paid_at);
  assert.equal(needsResume({ ...f, intake_data: {} }, paid), true);
  assert.equal(needsResume({ ...f, intake_data: { resume_path: 'x' } }, paid), false);
  assert.equal(needsResume({ ...f, intake_data: {} }, { ...paid, status: 'refunded' }), false);
});

test('the emails say not to pay again, and the rejection links to the same order', () => {
  const [, got] = receivedEmail('12345678-aaaa', 'Resume rewrite', '₹499', REF);
  const [, lost] = rejectedEmail({ id: '12345678-aaaa', slug: 'resume_remake', plan: 'Resume rewrite', amount: '₹499', reference: REF });
  for (const lines of [got, lost]) assert.match(lines.join('\n'), /do not pay again/);
  assert.match(lost.join('\n'), /\/checkout\/resume_remake\?order=12345678-aaaa/);
});

test('a payment already counted for one order cannot approve another, but two waiting orders do not block each other', async () => {
  const { db, tables } = fakeSupabase({ orders: [order({ status: 'pending_verification', payment_reference: REF }), order({ id: 'o2', user_id: 'u2', status: 'pending_verification', payment_reference: REF })] });
  const taken = () => referenceTaken(db, REF, 'o1', ['paid', 'refunded']);
  assert.equal(await taken(), false);
  tables.orders[1].status = 'paid';
  assert.equal(await taken(), true);
  tables.orders[1].status = 'refunded';
  assert.equal(await taken(), true);
});
