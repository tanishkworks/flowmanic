import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { everyRow, isId, listCustomers, ownResume, readMail, searchFilter, summarise } from '../src/lib/admin/customers';

const id = '00000000-0000-4000-8000-000000000002';

test('a search cannot add a filter or use wildcards', () => {
  assert.equal(searchFilter('  '), null);
  assert.equal(searchFilter('Kavya'), 'full_name.ilike.%Kavya%,email.ilike.%Kavya%');
  assert.equal(searchFilter('a_b%'), 'full_name.ilike.%a\\_b\\%%,email.ilike.%a\\_b\\%%');
  assert.equal(searchFilter('x),role.eq.(admin'), 'full_name.ilike."%x),role.eq.(admin%",email.ilike."%x),role.eq.(admin%"');
  // Quoted: the backslash is escaped once for LIKE and once for the quotes
  assert.equal(searchFilter('a",\\')?.split(',email')[0], 'full_name.ilike."%a\\",\\\\\\\\%"');
  assert.ok(!searchFilter('*')?.includes('*'));
});

test('a phone number is found however it was typed', () => {
  const phone = (q: string) => searchFilter(q)?.split('whatsapp_number.ilike.')[1];
  const full = '%9%0%0%0%0%0%0%0%0%2%';
  for (const q of ['+91 90000 00002', '09000000002', '(90000) 00002']) assert.equal(phone(q), full);
  assert.equal(phone('90000'), '%90000%');
  assert.equal(phone('kavya2'), undefined);
});

test('trial orders are not money, and finished work is not open', () => {
  const o = { user_id: id, status: 'paid' as const, amount_inr: 499, payment_provider: 'upi_verified' };
  const line = summarise(
    { id, full_name: null, email: null, whatsapp_number: null, created_at: '' },
    [{ ...o, id: '1' }, { ...o, id: '2', payment_provider: 'razorpay_test' }, { ...o, id: '3', status: 'pending_verification' }, { ...o, id: '4', user_id: 'x' }],
    [{ id: '1', user_id: id, service_type: 'resume_remake', status: 'completed' }, { id: '2', user_id: id, service_type: 'resume_remake', status: 'submitted' }],
  );
  assert.deepEqual([line.orders, line.trials, line.paidInr, line.toCheck, line.openWork.length], [2, 1, 499, 1, 1]);
});

test('reading goes on past 1000 rows and a failed read throws', async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => i);
  assert.deepEqual(await everyRow(async (a, b) => ({ data: rows.slice(a, b + 1), error: null, count: rows.length })), rows);
  await assert.rejects(everyRow(async () => ({ data: null, error: { message: 'lost' }, count: null })));

  const broken: unknown = new Proxy(() => {}, {
    get: (_, key) => (key === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: { message: 'lost' }, count: null }) : () => broken),
  });
  for (const show of ['all', 'paid', 'never'] as const) {
    await assert.rejects(listCustomers({ from: () => broken } as unknown as SupabaseClient, { q: '', show, page: 1 }));
  }
});

test('only a file in the customer’s own folder is their resume', () => {
  assert.equal(ownResume(id, ['other/uploads/a.pdf', null, `${id}/../other/a.pdf`]), null);
  assert.equal(ownResume(id, [null, `${id}/uploads/a.pdf`]), `${id}/uploads/a.pdf`);
  assert.equal(isId(id), true);
  assert.equal(isId(`${id},x`), false);
});

test('emails have limits and a one line subject', () => {
  assert.deepEqual(readMail({ subject: 'Hi\r\nBcc: a@b.c', message: ' one\r\ntwo ' }), { subject: 'Hi Bcc: a@b.c', message: 'one\ntwo' });
  assert.ok('error' in readMail({ subject: '', message: 'x' }));
  assert.ok('error' in readMail({ subject: 'x', message: ['x'] }));
  assert.ok('error' in readMail({ subject: 'x'.repeat(121), message: 'x' }));
  assert.ok('error' in readMail({ subject: 'x', message: 'x'.repeat(4001) }));
});
