import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../src/app/api/count/route';
import { isCounted, weeklyNumbers } from '../src/lib/counts';
import { fakeSupabase } from './fake-supabase';

// Monday 28 December 2026, 10:00 in India
const NOW = Date.parse('2026-12-28T04:30:00Z');

test('the weekly numbers cover seven full days and leave out trial orders and today', async () => {
  const { db } = fakeSupabase({
    site_counts: [
      { day: '2026-12-28', name: 'visit', total: 1000 },
      { day: '2026-12-27', name: 'visit', total: 30 },
      { day: '2026-12-21', name: 'visit', total: 12 },
      { day: '2026-12-20', name: 'visit', total: 5 },
      { day: '2026-12-13', name: 'visit', total: 900 },
      { day: '2026-12-22', name: 'resume_check_finished', total: 7 },
    ],
    orders: [
      { id: 'real', payment_provider: 'upi', status: 'paid', amount_inr: 499, paid_at: '2026-12-26T10:00:00Z' },
      { id: '1743bb66-9acb-4590-a62a-1f933790dd6b', payment_provider: 'upi', status: 'paid', amount_inr: 499, paid_at: '2026-12-25T06:26:00Z' },
      { id: 'waiting', payment_provider: 'upi', status: 'pending_verification', amount_inr: 499, paid_at: null },
    ],
  });
  const { subject, lines } = await weeklyNumbers(db, NOW);
  assert.equal(subject, 'Your week: 42 visits, 7 resume checks, 1 paid orders');
  assert.match(lines[0], /^2026-12-21 to 2026-12-27/);
  assert.ok(lines.includes('Visits: 42 (5)'));
  assert.ok(lines.includes('Paid orders: 1 (0)'));
  assert.ok(lines.includes('Money received: ₹499'));
});

test('numbers that cannot be read are an error, not a zero', async () => {
  const { db, fail } = fakeSupabase({ site_counts: [], orders: [] });
  fail.next = 'site_counts.select';
  await assert.rejects(weeklyNumbers(db, NOW));
});

test('only known names from our own pages are counted', async () => {
  assert.equal(isCounted('visit'), true);
  assert.equal(isCounted('toString'), false);
  const send = (body: string, headers: Record<string, string> = {}) =>
    POST(new Request('https://x.test/api/count', { method: 'POST', body, headers })).then((r) => r.status);
  assert.equal(await send('{"what":"anything"}'), 400);
  assert.equal(await send('null'), 400);
  assert.equal(await send('not json'), 400);
  assert.equal(await send('{"what":"visit"}', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await send('{"what":"visit"}', { 'sec-fetch-site': 'same-origin' }), 204);
});
