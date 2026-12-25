import assert from 'node:assert/strict';
import { cleanIntake } from '../src/lib/admin/rewrites';
import { test } from 'node:test';
import { checkCount, checkNotes, checkSheetLink, fileProblem, groupOf, isCustomerFile, isDeliverable, parseApplications, pathOf, promise, uploadPath } from '../src/lib/admin/rewrites';

const work = { service_type: 'resume_remake', status: 'submitted', created_at: '2026-12-20T00:00:00Z', delivered_resume_path: null, applications_completed: 0 } as const;
const paid = { status: 'paid', paid_at: '2026-12-21T00:00:00Z' } as const;
const bytes = (s: string) => new TextEncoder().encode(s);

test('refunded and finished jobs are not work to do', () => {
  assert.equal(groupOf(work, paid), 'todo');
  assert.equal(groupOf(work, null), 'todo');
  assert.equal(groupOf(work, { ...paid, status: 'refunded' }), 'finished');
  assert.equal(groupOf({ ...work, status: 'completed' }, paid), 'finished');
  assert.equal(groupOf({ ...work, service_type: 'auto_apply_400' }, paid), 'applying');
  const both = { ...work, service_type: 'interview_bundle', status: 'in_progress', delivered_resume_path: 'x' } as const;
  assert.equal(groupOf(both, paid), 'todo');
  assert.equal(groupOf({ ...both, applications_completed: 3 }, paid), 'finished');
});

test('the promise runs from payment, or from the request when nothing was paid', () => {
  assert.deepEqual(promise(work, paid), { from: paid.paid_at, hours: 48 });
  assert.deepEqual(promise({ ...work, service_type: 'free_audit' }, null), { from: work.created_at, hours: 24 });
});

test('an upload path always fits the customer it is for, whatever the file is called', () => {
  for (const name of ['Kavya..resume (final).PDF', '.pdf', 'रिज़्यूमे.pdf', '../../x.pdf', 'a'.repeat(300) + '.pdf']) {
    const path = uploadPath('u1', 'resume', name);
    assert.ok(isDeliverable('u1', 'resume', path), path);
    assert.equal(isDeliverable('u2', 'resume', path), false);
    assert.equal(isDeliverable('u1', 'docx', path), false);
    assert.ok(isCustomerFile('u1', path));
  }
  for (const bad of ['u1/uploads/resume_1766000000000_a.pdf', 'u1/deliverables/../u2/resume_1766000000000_a.pdf', 'u1/deliverables/x/resume_1766000000000_a.pdf', null, 7]) {
    assert.equal(isDeliverable('u1', 'resume', bad), false);
  }
});

test('a customer cannot point a download at someone else’s file', () => {
  const f = { user_id: 'u1', intake_data: { resume_path: 'u2/uploads/1_a.pdf' }, delivered_resume_path: null, delivered_docx_path: null, audit_pdf_path: null };
  assert.equal(pathOf(f, 'original'), null);
  assert.equal(pathOf(f, 'original', 'u1/uploads/1_mine.doc'), 'u1/uploads/1_mine.doc');
  assert.equal(pathOf(f, 'resume'), null);
  assert.equal(isCustomerFile('u1', 'u1/payment_proofs/p.pdf'), false);
});

test('files are checked by name, size and content', () => {
  const pdf = bytes('%PDF-1.7');
  assert.equal(fileProblem('resume', { name: 'a.PDF', size: 10 }, pdf), null);
  assert.equal(fileProblem('docx', { name: 'a.docx', size: 10 }, bytes('PK\x03\x04')), null);
  assert.match(fileProblem('docx', { name: 'a.pdf', size: 10 }, pdf)!, /\.docx/);
  assert.match(fileProblem('resume', { name: 'a.pdf', size: 6 * 1024 * 1024 }, pdf)!, /5 MB/);
  assert.match(fileProblem('resume', { name: 'a.pdf', size: 0 }, bytes(''))!, /empty/);
  assert.match(fileProblem('resume', { name: 'a.pdf', size: 10 }, bytes('PK\x03\x04'))!, /not a PDF/);
});

test('typed values are cleaned or refused', () => {
  assert.deepEqual(checkNotes({ flaws: [' a ', '', 'b'], rewritten_bullet: ' c ' }).value, { flaws: ['a', 'b'], rewritten_bullet: 'c' });
  assert.ok(checkNotes({ flaws: [1], rewritten_bullet: '' }).problem);
  assert.ok(checkNotes({ flaws: ['x'.repeat(301)], rewritten_bullet: '' }).problem);
  assert.equal(checkSheetLink('  ').value, null);
  assert.ok(checkSheetLink('https://docs.google.com/spreadsheets/d/1').value);
  assert.ok(checkSheetLink('https://docs.google.com.evil.example/x').problem);
  assert.ok(checkSheetLink('javascript:alert(1)').problem);
  assert.equal(checkCount(0).value, 0);
  for (const bad of [-1, 1.5, null, '5']) assert.ok(checkCount(bad).problem);
});

test('application lines are read whole or not at all', () => {
  assert.deepEqual(parseApplications('Acme, Intern\n\nBeta, Dev, naukri, https://x.example/a,b').value, [
    { company_name: 'Acme', job_title: 'Intern', platform: 'Email', job_url: null },
    { company_name: 'Beta', job_title: 'Dev', platform: 'Naukri', job_url: 'https://x.example/a,b' },
  ]);
  assert.match(parseApplications('Acme, Intern\nBeta').problem!, /^Line 2/);
  assert.match(parseApplications('Acme, Intern, Email, javascript:x').problem!, /https/);
  assert.ok(parseApplications('').problem);
});

test('text the customer wrote can never break the page', () => {
  assert.deepEqual(cleanIntake({ target_role: { a: 1 }, full_name: 5, notes: 'hello', resume_path: null }), { notes: 'hello' });
  assert.deepEqual(cleanIntake(null), {});
  assert.deepEqual(cleanIntake('x'), {});
});
