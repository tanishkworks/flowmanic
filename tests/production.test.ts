import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { BACKUP_BUCKET, makeBackup, restoreMissing, unpack } from '../src/lib/admin/backup';
import { reason } from '../src/lib/log';
import { markOrderPaidAndCreateFulfillment, markOrderRefunded } from '../src/lib/payments/fulfillment';
import { attachResume, openRewrites, orderIdFor, placedOrder, placeOrder, submitReference } from '../src/lib/payments/orders';
import { databaseFetch, within } from '../src/lib/timeout';
import { fakeSupabase } from './fake-supabase';

const KEY = 'b7c1a5de-0000-4000-8000-000000000001';
const form = ['resume_remake', '', { full_name: 'Asha' }];

test('one checkout form gives one order id, and anything different gives another', () => {
  const id = orderIdFor('u1', KEY, form);
  assert.match(id!, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(orderIdFor('u1', KEY, structuredClone(form)), id);
  for (const other of [orderIdFor('u2', KEY, form), orderIdFor('u1', `${KEY}x`, form), orderIdFor('u1', KEY, ['resume_remake', 'SAVE', { full_name: 'Asha' }])]) assert.notEqual(other, id);
  for (const bad of [undefined, null, '', 'short', 5, 'x'.repeat(65), "a'; drop table orders;--"]) assert.equal(orderIdFor('u1', bad, form), null);
});

test('from the button to the refund: two presses, two approvals, one order, one job', async () => {
  const { db, tables } = fakeSupabase(
    { orders: [], service_fulfillments: [], profiles: [{ id: 'u1', email: null }], campaigns: [] },
    { orders: 'id', service_fulfillments: 'order_id' },
  );
  const row = { id: orderIdFor('u1', KEY, form)!, user_id: 'u1', plan_slug: 'resume_remake' as const, amount_inr: 499, payment_provider: 'upi_verified', status: 'created' as const, created_at: '2026-12-25T00:00:00Z', intake_data: {} };

  const pressed = await Promise.all([placeOrder(db, row), placeOrder(db, row)]);
  assert.deepEqual(pressed.map((p) => p.again).sort(), [false, true]);
  assert.equal(tables.orders.length, 1);
  assert.equal(await placedOrder(db, 'someone-else', row.id), null, 'nobody else can read it by its id');

  const sent = await submitReference(db, { userId: 'u1', orderId: row.id, reference: '412345678911', proofPath: null });
  assert.ok(sent.ok && sent.fresh);
  assert.equal(await openRewrites(db), 1);

  const paid = await Promise.all([1, 2].map(() => markOrderPaidAndCreateFulfillment({ orderId: row.id }, { admin: db })));
  assert.ok(paid.every((p) => p.ok));
  assert.equal(paid.filter((p) => p.emailed !== undefined).length, 1, 'the payment is confirmed once');
  assert.equal(tables.service_fulfillments.length, 1);

  assert.deepEqual(await attachResume(db, 'u1', 'u1/uploads/1_cv.pdf'), [{ orderId: row.id, first: true }]);
  assert.equal(tables.service_fulfillments[0].intake_data.resume_path, 'u1/uploads/1_cv.pdf');

  assert.ok((await markOrderRefunded(db, row.id, {})).ok);
  assert.equal((await markOrderPaidAndCreateFulfillment({ orderId: row.id }, { admin: db })).ok, false, 'a late message cannot bring it back');
  assert.equal(await openRewrites(db), 0);
});

test('an order that could not be saved is an error, not an old order', async () => {
  const { db, fail } = fakeSupabase({ orders: [] }, { orders: 'id' });
  fail.next = 'orders.insert';
  await assert.rejects(placeOrder(db, { id: 'x', user_id: 'u1' }), /connection lost/);
});

/** Files kept in memory, with the calls the backup makes. */
function storage(db: ReturnType<typeof fakeSupabase>['db'], isPublic = false) {
  const files = new Map<string, Uint8Array>();
  let bucket: { public: boolean } | null = isPublic ? { public: true } : null;
  const ok = (data: unknown) => ({ data, error: null });
  Object.assign(db, {
    storage: {
      getBucket: async () => ok(bucket),
      createBucket: async (_: string, o: { public: boolean }) => ((bucket = o), ok({})),
      from: (name: string) => (
        assert.equal(name, BACKUP_BUCKET),
        {
          upload: async (n: string, body: Uint8Array) => (files.set(n, body), ok({})),
          download: async (n: string) => ok(new Blob([new Uint8Array(files.get(n)!)])),
          list: async () => ok([...files.keys()].map((n) => ({ name: n }))),
          remove: async (names: string[]) => (names.forEach((n) => files.delete(n)), ok([])),
        }
      ),
    },
  });
  return { files, bucket: () => bucket };
}

test('a backup is private, holds every row, and brings back what was deleted without touching the rest', async () => {
  const orders = Array.from({ length: 1203 }, (_, i) => ({ id: `o${i}`, amount_inr: 499 }));
  const { db, tables } = fakeSupabase({ orders, profiles: [{ id: 'u1', full_name: 'आशा' }], gmail_connections: [{ id: 'g', refresh_token_enc: 'secret' }] }, { orders: 'id', profiles: 'id' });
  const { files, bucket } = storage(db);
  files.set('2026-12-01.json.gz', new Uint8Array());
  files.set('2026-12-12.json.gz', new Uint8Array());
  files.set('notes.txt', new Uint8Array());

  assert.deepEqual(await makeBackup(db, new Date('2026-12-25T20:30:00Z')), { file: '2026-12-25.json.gz', rows: 1204, deleted: 1 });
  assert.deepEqual(bucket(), { public: false });
  assert.deepEqual([...files.keys()].sort(), ['2026-12-12.json.gz', '2026-12-25.json.gz', 'notes.txt']);

  const saved = unpack(files.get('2026-12-25.json.gz')!);
  assert.equal(JSON.stringify(saved).includes('secret'), false);
  tables.orders.splice(10, 3);
  tables.orders[0].amount_inr = 1;
  const back = await restoreMissing(db, saved);
  assert.deepEqual([back.orders, back.profiles, tables.orders.length, tables.orders[0].amount_inr], [3, 0, 1203, 1]);
});

test('no backup goes into a public folder, and a failed read saves nothing', async () => {
  const open = fakeSupabase({});
  const a = storage(open.db, true);
  await assert.rejects(makeBackup(open.db), /open to everyone/);
  const broken = fakeSupabase({});
  const b = storage(broken.db);
  broken.fail.next = 'orders.select';
  await assert.rejects(makeBackup(broken.db), /connection lost/);
  assert.equal(a.files.size + b.files.size, 0);
  assert.throws(() => unpack(Buffer.from('not a backup')));
});

test('a database that never answers gives an error after one wait', async (t) => {
  let asked = 0;
  const server = createServer(() => void asked++).listen(0, '127.0.0.1');
  t.after(() => (server.closeAllConnections(), server.close()));
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as { port: number };
  const real = AbortSignal.timeout;
  AbortSignal.timeout = () => real.call(AbortSignal, 150);
  t.after(() => void (AbortSignal.timeout = real));
  const db = createClient(`http://127.0.0.1:${port}`, 'k', { auth: { persistSession: false }, global: { fetch: databaseFetch } });
  const { error } = await db.from('plans').select('slug');
  assert.match(error?.message ?? '', /no answer/);
  assert.equal(asked, 1);
});

test('waiting for a service ends in time, and logs hold no addresses', async () => {
  await assert.rejects(within(20, 'Resend', new Promise(() => {})), /Resend did not answer/);
  assert.equal(await within(1000, 'Resend', Promise.resolve(1)), 1);
  assert.equal(reason({ message: 'Cannot send to asha.k@example.com now' }), 'Cannot send to [email] now');
  assert.equal(reason({ code: 5 }), 'unknown error');
});
