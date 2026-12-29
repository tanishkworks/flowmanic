import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../src/app/api/resume-check/route';
import { contactRows, listCustomers } from '../src/lib/admin/customers';
import { leadMeta, nextLead, readLead } from '../src/lib/check-lead';
import { improveLine } from '../src/lib/resume-check/improve';
import { fakeSupabase } from './fake-supabase';

const NOW = new Date('2026-12-29T10:00:00Z');
const at = NOW.toISOString();

test('permission to contact is only ever a plain yes, and a new score never changes it', () => {
  assert.deepEqual(nextLead(null, { score: 58 }, NOW), { contact: false, score: 58, checked_at: at });
  const yes = nextLead(null, { score: 58, contact: true }, NOW)!;
  assert.deepEqual(yes, { score: 58, checked_at: at, contact: true, contact_at: at });
  const later = nextLead(yes, { score: 70 }, new Date('2026-12-30T10:00:00Z'))!;
  assert.deepEqual([later.score, later.contact, later.contact_at], [70, true, at]);
  assert.equal(nextLead(yes, { contact: false }, NOW)!.contact, false);
  for (const bad of [null, {}, [], 'x', { score: 101 }, { score: 5.5 }, { score: '58' }, { contact: 'true' }, { contact: 1 }, { score: 5, contact: null }]) assert.equal(nextLead(null, bad), null);
  assert.deepEqual(readLead(leadMeta(yes)), yes);
  assert.equal(readLead({ provider: 'google' }), null);
  assert.equal(readLead({ resume_check: { contact: 'yes' } })!.contact, false);
});

test('strangers and other websites save nothing', async () => {
  const send = (body: string, headers: Record<string, string> = {}) => POST(new Request('https://x.test/api/resume-check', { method: 'POST', body, headers })).then((r) => r.status);
  assert.equal(await send('{"score":5}', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await send('{"score":500}'), 400);
  assert.equal(await send('null'), 400);
  assert.equal(await send(JSON.stringify({ score: 5, text: 'x'.repeat(300) }), { 'content-length': '320' }), 413);
});

test('the contacts list holds only people who said yes', async () => {
  const person = (id: string) => ({ id, full_name: `Name ${id}`, email: `${id}@example.com`, whatsapp_number: null, role: 'user', created_at: at });
  const { db } = fakeSupabase({ profiles: [person('yes'), person('no'), person('none')], orders: [], service_fulfillments: [] });
  const users = [
    { id: 'yes', app_metadata: { provider: 'google', resume_check: { score: 58, checked_at: at, contact: true, contact_at: at } } },
    { id: 'no', app_metadata: { resume_check: { score: 40, checked_at: at, contact: false } } },
    { id: 'none', app_metadata: {} },
  ];
  let broken = false;
  Object.assign(db, { auth: { admin: { listUsers: async () => (broken ? { data: { users: [] }, error: { message: 'down' } } : { data: { users }, error: null }) } } });
  const rows = await contactRows(db, (x) => x);
  assert.deepEqual(rows.slice(1), [['Name yes', 'yes@example.com', null, 58, at, at]]);
  broken = true;
  await assert.rejects(contactRows(db, (x) => x));
  await assert.rejects(listCustomers(db, { q: '', show: 'contact', page: 1 }));
});

test('rewritten lines never claim more than the person wrote', () => {
  const show = (l: string) => improveLine(l)?.after.map((p) => (typeof p === 'string' ? p : `[${p.gap}]`)).join('') ?? null;
  assert.equal(show('Responsible for managing stock of 200 items.'), 'Managed stock of 200 items');
  assert.equal(show('Helped the sales team with weekly reports'), '[Built, updated or checked] weekly reports for the sales team, used by [who] every [day, week or month]');
  assert.equal(show('Studied customer data from a public telecom set'), 'Studied customer data from a public telecom set, covering [how many] rows');
  // Helping to do something is not doing it, and we cannot tell which part was theirs
  assert.equal(show('Assisted in preparing tax returns'), null);
  assert.equal(show('Received second prize at the college fest'), null);
  assert.equal(show('Presented the findings to a class of 60'), null);
});
