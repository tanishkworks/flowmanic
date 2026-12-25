import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { csvCell, dueText, hoursLeft } from '../src/components/admin/ui';
import { isOwner } from '../src/lib/admin/owner';

const hash = createHash('sha256').update('boss@example.com').digest('hex');
const boss = { id: '1', email: 'boss@example.com', emailConfirmed: true };
const admin = { role: 'admin' };

test('only the owner email with the admin role opens the dashboard', () => {
  assert.equal(isOwner({ user: boss, profile: admin }, hash), true);
  assert.equal(isOwner({ user: { ...boss, email: 'Boss@Example.com' }, profile: admin }, hash), true);
  assert.equal(isOwner({ user: null, profile: admin }, hash), false);
  assert.equal(isOwner({ user: boss, profile: null }, hash), false);
  assert.equal(isOwner({ user: boss, profile: { role: 'user' } }, hash), false);
  assert.equal(isOwner({ user: { ...boss, emailConfirmed: false }, profile: admin }, hash), false);
  assert.equal(isOwner({ user: { ...boss, email: 'boss+1@example.com' }, profile: admin }, hash), false);
  assert.equal(isOwner({ user: { ...boss, email: undefined }, profile: admin }, hash), false);
  // The real owner is somebody else
  assert.equal(isOwner({ user: boss, profile: admin }), false);
});

test('spreadsheet cells cannot run as formulas', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell(-5), '-5');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
});

test('the 48 hour promise counts down and then says late', () => {
  const now = Date.parse('2026-12-25T00:00:00Z');
  assert.equal(hoursLeft('2026-12-24T00:00:00Z', 48, now), 24);
  assert.equal(dueText(hoursLeft('2026-12-22T00:00:00Z', 48, now)), '24 h late');
});
