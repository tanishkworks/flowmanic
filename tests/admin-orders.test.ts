import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanSearch, idRange, isUuid, readAll, spaced, stamp } from '../src/lib/admin/orders';
import { dueText } from '../src/components/admin/ui';
import { headline, incomeByDay, nextToDo, type Task } from '../src/lib/admin/today';

test('searched text cannot change the database filter', () => {
  assert.equal(cleanSearch('  a,status.eq.paid)("*%\\ '), 'a status.eq.paid');
  assert.equal(cleanSearch("Zoë O'Neil-Rao"), "Zoë O'Neil-Rao");
  assert.equal(cleanSearch('कविता नायर'), 'कविता नायर');
  assert.equal(cleanSearch('a_b+1@x.in'), 'a_b+1@x.in');
});

test('the start of an order number finds its range of ids', () => {
  assert.deepEqual(idRange('A0000001'), ['a0000001-0000-0000-0000-000000000000', 'a0000001-ffff-ffff-ffff-ffffffffffff']);
  const id = '4566f0c5-5a2e-4b10-83e6-597c0e70028f';
  assert.deepEqual(idRange(id), [id, id]);
  assert.equal(idRange('kavya'), null);
  assert.equal(idRange('abc'), null);
  assert.ok(isUuid(id));
  assert.ok(!isUuid('-'.repeat(36)));
});

test('reading goes on past 1000 rows and stops on an error', async () => {
  const table = Array.from({ length: 2345 }, (_, i) => i);
  // The server hands out fewer rows than asked for
  const page = async (from: number, to: number) => ({ data: table.slice(from, Math.min(to + 1, from + 700)), error: null });
  assert.deepEqual(await readAll<number>(page), table);
  await assert.rejects(readAll(async (from) => (from ? { data: null, error: { message: 'lost' } } : { data: [1], error: null })), /lost/);
});

test('references and dates are easy to read in a spreadsheet', () => {
  assert.equal(spaced('412345678911'), '4123 4567 8911');
  assert.equal(spaced('pay_x'), 'pay_x');
  assert.equal(stamp('2026-12-24T20:00:00Z'), '2026-12-25 01:30');
});

test('income is put on the day in India, without trials and refunds', () => {
  const now = Date.parse('2026-12-25T10:00:00Z');
  const o = (paid_at: string, x = {}) => ({ id: 'x', payment_provider: 'upi_verified', status: 'paid' as const, amount_inr: 499, paid_at, ...x });
  const days = incomeByDay(
    [o('2026-12-24T18:29:00Z'), o('2026-12-24T18:31:00Z'), o('2026-12-25T01:00:00Z', { payment_provider: 'razorpay_test' }), o('2026-12-25T01:00:00Z', { status: 'refunded' })],
    3,
    now,
  );
  assert.deepEqual(days.map((d) => d.inr), [499, 499, 0]);
  assert.equal(days[0].start, Date.parse('2026-12-24T18:30:00Z'));
});

test('late work comes first but payments stay on the list', () => {
  const t = (kind: Task['kind'], at: number, late = false): Task => ({ kind, id: `${kind}${at}`, title: '', detail: '', href: '', late, at });
  const many = Array.from({ length: 9 }, (_, i) => t('rewrite', i, true));
  assert.deepEqual(nextToDo([...many, t('payment', 50), t('rewrite', 99)]).map((x) => x.id), ['rewrite0', 'rewrite1', 'rewrite2', 'rewrite3', 'rewrite4', 'payment50']);
  assert.deepEqual(nextToDo([t('rewrite', 9), t('payment', 7), t('payment', 5)]).map((x) => x.id), ['payment5', 'payment7', 'rewrite9']);
});

test('long delays are counted in days', () => {
  assert.equal(dueText(-452), '18 days late');
  assert.equal(dueText(-12), '12 h late');
  assert.equal(dueText(5), '5 h left');
});

test('the headline never says all is well when a read failed', () => {
  assert.equal(headline(1, 2), '1 payment to check and 2 rewrites to deliver');
  assert.equal(headline(0, 0), 'Nothing needs you now');
  assert.equal(headline(null, 0), 'Some of today could not be read');
});
