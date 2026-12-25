import assert from 'node:assert/strict';
import { test } from 'node:test';
import { remindOwner, reminderFor } from '../src/lib/admin/reminders';
import { fakeSupabase } from './fake-supabase';

const H = 3_600_000;
const T = Date.parse('2026-12-25T00:00:00.000Z');
const at = (h: number) => new Date(T + h * H).toISOString();
const setup = () =>
  fakeSupabase({
    orders: [
      { id: 'pay00001', plan_slug: 'resume_remake', amount_inr: 499, status: 'pending_verification', created_at: at(-90), paid_at: null, intake_data: { reference_sent_at: at(0) }, due_told: null },
      { id: 'job00001', plan_slug: 'resume_remake', amount_inr: 499, status: 'paid', created_at: at(0), paid_at: at(0), intake_data: {}, due_told: null },
      { id: 'job00002', plan_slug: 'resume_remake', amount_inr: 499, status: 'paid', created_at: at(0), paid_at: at(0), intake_data: {}, due_told: null },
    ],
    service_fulfillments: [
      { id: 'w1', order_id: 'job00001', service_type: 'resume_remake', status: 'submitted', delivered_resume_path: null, applications_completed: 0, intake_data: { resume_path: 'u/uploads/a.pdf' }, created_at: at(0), due_told: null },
      { id: 'w2', order_id: 'job00002', service_type: 'resume_remake', status: 'submitted', delivered_resume_path: null, applications_completed: 0, intake_data: {}, created_at: at(0), due_told: null },
    ],
  });

test('a deadline is mentioned before it, when it passes, and then once a day', () => {
  const mark = (h: number) => reminderFor(at(0), 24, T + h * H)?.split(' ')[0] ?? null;
  assert.deepEqual([1, 12, 12.5, 23.9, 24.5, 47.9, 48.5].map(mark), [null, null, 'soon', 'soon', 'late0', 'late0', 'late1']);
});

test('each reminder is sent once, and a job without a resume is left out', async () => {
  const { db, tables } = setup();
  const mails: { subject: string; lines: string[] }[] = [];
  const send = async (subject: string, lines: string[]) => (mails.push({ subject, lines }), true);

  assert.equal(await remindOwner(db, send, T + 2 * H), 0);
  assert.equal(await remindOwner(db, send, T + 13 * H), 1);
  assert.equal(await remindOwner(db, send, T + 14 * H), 0);
  assert.match(mails[0].subject, /^Due soon: 1 thing/);
  assert.match(mails[0].lines[0], /Check payment, ₹499, order pay00001: 11 h left/);

  tables.orders[0].status = 'paid';
  assert.equal(await remindOwner(db, send, T + 37 * H), 1);
  assert.match(mails[1].lines[0], /order job00001/);
  assert.equal(await remindOwner(db, send, T + 49 * H), 1);
  assert.match(mails[2].subject, /^Late: 1 promise /);
  assert.equal(mails.flatMap((m) => m.lines).some((l) => l.includes('job00002')), false);
});

test('a reminder that could not be sent is tried again', async () => {
  const { db, tables } = setup();
  await assert.rejects(remindOwner(db, async () => false, T + 13 * H));
  assert.equal(tables.orders[0].due_told, null);
  assert.equal(await remindOwner(db, async () => true, T + 13 * H), 1);
});
