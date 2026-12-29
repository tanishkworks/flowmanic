import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { EXPERIENCE_LEVELS } from '../src/config/brand';

// A tiny stand-in for the database API: it answers from a list and remembers every request.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';

type Call = { method: string; table: string; query: URLSearchParams; body: any };
let calls: Call[] = [];
let answer: (c: Call) => unknown[] = () => [];

globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const call: Call = {
    method: init.method || 'GET',
    table: url.pathname.replace('/rest/v1/', ''),
    query: url.searchParams,
    body: init.body ? JSON.parse(init.body) : null,
  };
  calls.push(call);
  const rows = answer(call);
  const single = new Headers(init.headers).get('accept')?.includes('pgrst.object');
  return new Response(JSON.stringify(single ? (rows[0] ?? null) : rows), {
    status: 200,
    headers: { 'content-type': 'application/json', 'content-range': `0-0/${rows.length}` },
  });
}) as typeof fetch;

const USER = '11111111-1111-4111-8111-111111111111';
const CAMPAIGN = '22222222-2222-4222-8222-222222222222';
const MATCH = '33333333-3333-4333-8333-333333333333';
const base = {
  id: CAMPAIGN, user_id: USER, fulfillment_id: 'f1', status: 'running', roles: ['Backend developer'], locations: ['Pune'],
  remote_ok: true, experience_years: 0, excluded_companies: [], answers: { current_ctc: 'kept' }, resume_path: `${USER}/uploads/1_cv.pdf`,
  resume_text: 'text', resume_approved_at: '2026-01-01T00:00:00Z', target: 400, first_sent_at: null, created_at: '2026-01-01T00:00:00Z',
};
const writes = () => calls.filter((c) => c.method !== 'GET' && c.method !== 'HEAD');

let lib: typeof import('../src/lib/apply/campaign');
let shared: typeof import('../src/components/portal/shared');

beforeEach(async () => {
  lib ??= await import('../src/lib/apply/campaign');
  shared ??= await import('../src/components/portal/shared');
  calls = [];
  answer = () => [];
});

describe('what the customer types', () => {
  const good = { roles: ['SDE'], locations: ['Pune'], remote_ok: false, experience_years: '1' };

  it('cleans lists: no repeats, no control characters, limited length', () => {
    assert.deepEqual(lib.cleanList([' Pune ', 'pune', 'Delhi\nNCR', '', 5], 10), ['Pune', 'Delhi NCR']);
    assert.equal(lib.cleanList(Array.from({ length: 50 }, (_, i) => `r${i}`), 10).length, 10);
  });

  it('needs a role, and a city unless remote is allowed', () => {
    assert.throws(() => lib.parsePreferences({ ...good, roles: [] }), /job role/);
    assert.throws(() => lib.parsePreferences({ ...good, locations: [] }), /city/);
    assert.deepEqual(lib.parsePreferences({ ...good, locations: [], remote_ok: true }).locations, []);
    assert.throws(() => lib.parsePreferences({ ...good, experience_years: 'x' }), /experience/);
    assert.throws(() => lib.parsePreferences({ ...good, experience_years: null }), /experience/);
  });

  it('accepts only real web addresses and phone numbers', () => {
    const a = (answers: object) => lib.parsePreferences({ ...good, answers }).answers;
    assert.equal(a({ linkedin: 'linkedin.com/in/x' }).linkedin, 'https://linkedin.com/in/x');
    assert.throws(() => a({ linkedin: 'https://linkedin.com.evil.test/in/x' }), /LinkedIn/);
    assert.throws(() => a({ portfolio: 'javascript:alert(1)' }), /portfolio/);
    assert.throws(() => a({ phone: '123' }), /phone/);
    assert.equal(a({ phone: '+91 98765 43210' }).phone, '+91 98765 43210');
  });

  it('never claims more experience than given', () => {
    assert.deepEqual([...EXPERIENCE_LEVELS, '2+ years', ''].map((l) => lib.yearsFromLevel(l)), [0, 0, 1, 3, 6, 10, 2, 0]);
  });
});

describe('resume', () => {
  it('path must be a PDF or DOCX in the customer’s own folder', () => {
    assert.ok(lib.isOwnResumePath(USER, `${USER}/uploads/1_cv.pdf`));
    assert.ok(lib.isOwnResumePath(USER, `${USER}/deliverables/resume_1_cv.docx`));
    for (const bad of [
      `${USER}/uploads/../../other/uploads/a.pdf`, `${USER}/uploads/a..pdf`, `other/uploads/a.pdf`, `${USER}/payment_proofs/a.pdf`,
      `${USER}/uploads/a.png`, `${USER}/uploads/x/a.pdf`, `${USER}2/uploads/a.pdf`, `/${USER}/uploads/a.pdf`, `${USER}/uploads/a%2e.pdf`, null, '',
    ]) assert.equal(lib.isOwnResumePath(USER, bad), false, String(bad));
  });

  it('a new file removes the approval, stops sending and has emails written again', async () => {
    answer = (c) => (c.table === 'campaigns' && c.method === 'GET' ? [base] : [{ id: 'x' }]);
    const out = await lib.setResume(USER, CAMPAIGN, `${USER}/uploads/2_new.pdf`);
    assert.equal(out.status, 'setup');
    const [first, second, third, fourth] = writes();
    assert.equal(first.body.resume_approved_at, null);
    assert.equal(first.body.resume_text, null);
    assert.equal(first.query.get('user_id'), `eq.${USER}`);
    assert.equal(second.query.get('status'), 'eq.running');
    assert.deepEqual([third.table, third.query.get('status'), third.body.status, third.body.body], ['job_matches', 'eq.ready', 'found', null]);
    assert.deepEqual([fourth.table, fourth.query.get('status'), fourth.body], ['job_matches', 'eq.skipped', { subject: null, body: null }]);
  });

  it('is not approved without the tick, or when the file on the page is an old one', async () => {
    answer = () => [{ ...base, status: 'setup' }];
    await assert.rejects(lib.approveResume(USER, CAMPAIGN, base.resume_path, false), /Tick the box/);
    await assert.rejects(lib.approveResume(USER, CAMPAIGN, `${USER}/uploads/old.pdf`, true), /changed/);
    assert.equal(writes().length, 0);
  });
});

describe('what hiring software reads', () => {
  const row = { user_id: USER, intake_data: { resume_path: 'someone-else/uploads/a.pdf' }, delivered_resume_path: null };
  it('is only for the owner or an admin', async () => {
    answer = () => [row];
    await assert.rejects(lib.readResumes('44444444-4444-4444-8444-444444444444', false, CAMPAIGN), /could not find/);
    await assert.rejects(lib.readResumes(USER, false, 'x'), /could not find/);
    assert.ok(await lib.readResumes('44444444-4444-4444-8444-444444444444', true, CAMPAIGN));
  });
  it('never opens a file from another person’s folder, even for an admin', async () => {
    answer = () => [row];
    for (const admin of [false, true]) {
      const out = await lib.readResumes(USER, admin, CAMPAIGN);
      assert.deepEqual(out, { uploaded: { text: null, problems: ['We could not open this file.'] }, rewritten: null });
    }
    assert.ok(calls.every((c) => c.table === 'service_fulfillments'));
  });
  it('reports a missing email address or phone number and nothing else', () => {
    assert.deepEqual(lib.readingProblems('a@b.in, +91 98765 43210'), []);
    assert.equal(lib.readingProblems('Backend intern 2024').length, 2);
  });
});

describe('steps and status', () => {
  it('lists what is missing, and never waits for Gmail', () => {
    assert.deepEqual(lib.missingSteps(base as any), []);
    assert.deepEqual(lib.missingSteps({ ...base, roles: [], resume_approved_at: null } as any), ['preferences', 'resume']);
  });

  it('starts only from setup', async () => {
    for (const status of ['paused', 'stopped', 'done']) {
      calls = [];
      answer = (c) => (c.table === 'campaigns' ? [{ ...base, status }] : []);
      assert.equal(await lib.refreshCampaignStatus(CAMPAIGN), status);
      assert.equal(writes().length, 0);
    }
    calls = [];
    answer = (c) => (c.table === 'campaigns' ? [{ ...base, status: 'setup' }] : []);
    assert.equal(await lib.refreshCampaignStatus(CAMPAIGN), 'running');
    assert.equal(writes()[0].query.get('status'), 'eq.setup');
  });

  it('makes no campaign for an unpaid order or a plan without applying', async () => {
    const f = { id: 'f1', user_id: USER, order_id: 'o1', service_type: 'auto_apply_400', applications_target: 400, intake_data: {} };
    answer = (c) => (c.table === 'service_fulfillments' ? [f] : c.table === 'orders' ? [{ status: 'refunded' }] : []);
    assert.equal(await lib.ensureCampaign('f1'), null);
    answer = (c) => (c.table === 'service_fulfillments' ? [{ ...f, service_type: 'resume_remake', applications_target: 0 }] : []);
    assert.equal(await lib.ensureCampaign('f1'), null);
    assert.equal(writes().length, 0);
  });

  it('a bundle waits for the rewritten resume, not the uploaded one', async () => {
    const f = {
      id: 'f1', user_id: USER, order_id: null, service_type: 'interview_bundle', applications_target: 400, delivered_resume_path: null,
      intake_data: { target_role: 'SDE, Backend', preferred_locations: 'Pune, Remote', resume_path: `${USER}/uploads/old.pdf`, linkedin_url: 'not a link' },
    };
    let made = false;
    answer = (c) => {
      if (c.table === 'service_fulfillments') return [f];
      if (c.table === 'campaigns' && c.method === 'POST') made = true;
      return c.table === 'campaigns' && made ? [base] : [];
    };
    assert.ok(await lib.ensureCampaign('f1'));
    const row = writes()[0].body;
    assert.equal(row.resume_path, null);
    assert.deepEqual([row.roles, row.locations, row.answers.linkedin], [['SDE', 'Backend'], ['Pune'], '']);
  });
});

describe('jobs on the list', () => {
  it('a job that did not fit cannot be opened or put back', async () => {
    answer = () => [{ id: MATCH, user_id: USER, channel: 'link', status: 'skipped', error: 'low_match' }];
    await assert.rejects(lib.readMatch(USER, MATCH), (e: any) => e.status === 404);
    await assert.rejects(lib.unskipMatch(USER, MATCH), (e: any) => e.status === 404);
    assert.equal(writes().length, 0);
  });
  it('knows which jobs need the Adzuna label', () => {
    assert.deepEqual(['adzuna', 'adzuna:in', 'lever:adzunax', ''].map(shared.isAdzuna), [true, true, false, false]);
  });
  it('counts open jobs without our own notes', async () => {
    await lib.countOpenJobs();
    assert.equal(calls[0].query.get('source'), 'not.like.\\_%');
  });
  const match = { id: MATCH, user_id: USER, campaign_id: CAMPAIGN, channel: 'email', status: 'sending', to_email: 'HR@Acme.test', subject: 's', body: 'b', outcome: 'none' };

  it('skips only a ready row, so an email being sent is out of reach', async () => {
    answer = (c) => (c.method === 'GET' ? [match] : []);
    await assert.rejects(lib.skipMatch(USER, MATCH), /already being sent/);
    const [w] = writes();
    assert.deepEqual([w.query.get('status'), w.query.get('user_id')], ['eq.ready', `eq.${USER}`]);
  });

  it('looks up every row by owner', async () => {
    await assert.rejects(lib.readMatch(USER, MATCH), (e: any) => e.status === 404);
    assert.equal(calls[0].query.get('user_id'), `eq.${USER}`);
    await assert.rejects(lib.setPaused(USER, CAMPAIGN, true), (e: any) => e.status === 404);
    calls = [];
    await assert.rejects(lib.readMatch(USER, "x' or 1=1"), (e: any) => e.status === 404);
    assert.equal(calls.length, 0);
  });

  it('takes an outcome only for something that was sent', async () => {
    await assert.rejects(lib.setOutcome(USER, MATCH, 'won'), /options/);
    answer = () => [{ ...match, status: 'ready' }];
    await assert.rejects(lib.setOutcome(USER, MATCH, 'interview'), /not been sent/);
    answer = () => [{ ...match, channel: 'link', status: 'applied' }];
    await assert.rejects(lib.setOutcome(USER, MATCH, 'bounced'), /not sent by email/);
    assert.equal(writes().length, 0);
  });

  it('an email that came back is noted, and one customer cannot block an address for everyone', async () => {
    answer = () => [{ ...match, status: 'sent' }];
    await lib.setOutcome(USER, MATCH, 'bounced');
    assert.equal(writes().some((c) => c.table === 'do_not_email'), false);
    assert.equal(writes().find((c) => c.table === 'job_matches')!.body.outcome, 'bounced');
    calls = [];
    answer = () => [{ ...match, status: 'sent', outcome: 'bounced' }];
    await lib.setOutcome(USER, MATCH, 'none');
    assert.equal(writes().some((c) => c.table === 'do_not_email'), false);
    assert.equal(writes().find((c) => c.table === 'job_matches')!.body.outcome, 'none');
  });
});

describe('admin', () => {
  it('needs a reason to stop', async () => {
    await assert.rejects(lib.stopCampaign(CAMPAIGN, '  '), /reason/);
  });
  it('does not restart a refunded order', async () => {
    answer = () => [{ id: CAMPAIGN, f: { order: { status: 'refunded' } } }];
    await assert.rejects(lib.restartCampaign(CAMPAIGN), /refunded/);
    assert.equal(writes().length, 0);
  });
  it('says which settings are missing and never shows a value', () => {
    const s = lib.systemStatus({ VERCEL: 'very-secret-value', JOB_BOARDS: 'lever:acme', GOOGLE_CLIENT_ID: 'id-value' });
    assert.ok(s.find((x) => x.name === 'Automatic runs')!.ready);
    assert.deepEqual(s[0].settings, ['GOOGLE_CLIENT_SECRET', 'GMAIL_TOKEN_KEY']);
    assert.doesNotMatch(JSON.stringify(s), /very-secret-value|id-value|lever:acme/);
  });
});

describe('download and links', () => {
  it('stops spreadsheet formulas and keeps quotes', () => {
    for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '  =1', '\t=1', '\r=1', '\uff1d1', '|calc']) assert.match(lib.csvCell(bad), /^"'/, JSON.stringify(bad));
    assert.equal(lib.csvCell('He said "hi", ok'), '"He said ""hi"", ok"');
    assert.equal(lib.csvCell('Acme-India'), '"Acme-India"');
    assert.equal(lib.csvCell(null), '""');
  });
  it('opens https links only', () => {
    assert.equal(shared.safeHttps('https://a.test/x'), 'https://a.test/x');
    for (const bad of ['http://a.test', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pw@a.test', 'x', null]) assert.equal(shared.safeHttps(bad), null);
  });
  it('starts the day at midnight in India', () => {
    assert.equal(shared.istDayStart(new Date('2026-01-01T18:29:59Z')).toISOString(), '2025-12-31T18:30:00.000Z');
    assert.equal(shared.istDayStart(new Date('2026-01-01T18:30:00Z')).toISOString(), '2026-01-01T18:30:00.000Z');
  });
  it('does not list a hand-added row twice when it belongs to a match', () => {
    const row = (company_name: string) =>
      ({ id: company_name, fulfillment_id: 'f', user_id: USER, company_name, job_title: 'Dev', platform: 'Email', job_url: 'http://x.test', status: 'interview', applied_at: '2026-01-01' }) as any;
    const out = lib.logRows([row('Acme'), row('Other')], [{ job: { company: 'acme', title: 'dev' } as any }]);
    assert.deepEqual(out.map((r) => [r.company, r.outcome, r.url]), [['Other', 'interview', null]]);
  });
});
