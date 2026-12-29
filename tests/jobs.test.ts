import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { extractResumeText } from '../src/lib/resume/extract';
import { allBoards, BUILT_IN_BOARDS, parseBoards } from '../src/lib/jobs/boards';
import { extractApplyEmail, isUsableApplyAddress } from '../src/lib/jobs/email';
import { parseCsv, readImport } from '../src/lib/jobs/import';
import { istDate, isExcluded, MAX_PER_COMPANY, ruleScore, type PoolJob, type Wants } from '../src/lib/jobs/match';
import { isIndianPlace, placeFits } from '../src/lib/jobs/places';
import { EMAIL_BUFFER, LINKS_PER_DAY, Plan, type SeenMatch } from '../src/lib/jobs/plan';
import { roleSimilarity } from '../src/lib/jobs/roles';
import { fetchBoard, isAdzunaEnabled, smartRecruitersDetail, type Fetch } from '../src/lib/jobs/sources';
import { htmlToText, safeUrl } from '../src/lib/jobs/text';
import { parseYears } from '../src/lib/jobs/years';
import type { Campaign } from '../src/lib/apply/types';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const serve = (routes: Record<string, unknown>): { f: Fetch; urls: string[] } => {
  const urls: string[] = [];
  const f = (async (u: string | URL | Request) => {
    const url = String(u);
    urls.push(url);
    const hit = Object.keys(routes).find((k) => url.includes(k));
    if (!hit) return json({ error: 'nope' }, 404);
    const v = routes[hit];
    return v instanceof Response ? v.clone() : json(v);
  }) as Fetch;
  return { f, urls };
};

// ---------------------------------------------------------------- application emails

test('application email: accepts only a clear invitation to apply', () => {
  const yes: [string, string][] = [
    ['Interested candidates may send their CV to: hr.hiring@acme.in', 'hr.hiring@acme.in'],
    ['Please share your updated resume at Careers@Acme.co.in with the subject "Sales".', 'careers@acme.co.in'],
    ['To apply, write to jobs@acme.com.', 'jobs@acme.com'],
    ['Email talent@acme.com with your resume and a short note.', 'talent@acme.com'],
    ['How to apply\nEmail: work@acme.io', 'work@acme.io'],
    ['Drop your resume on priya.s@acme.com or call us.', 'priya.s@acme.com'],
    ['Applications can be mailed to recruitment@acme.org', 'recruitment@acme.org'],
    ['Interested? Send your portfolio to design@acme.studio', 'design@acme.studio'],
  ];
  for (const [text, email] of yes) {
    const r = extractApplyEmail(text);
    assert.equal(r?.email, email, text);
    assert.ok(r!.evidence.toLowerCase().includes(email));
  }
});

test('application email: never picks accommodation, scam, privacy, press or helper addresses', () => {
  const no = [
    // Taken from the wording real boards use
    'If you need an accommodation to participate in the application process, please contact hr@acme.com.',
    'Applicants with a disability can email their application needs to careers@acme.com.',
    'If you require assistance with your application, send your resume to jobs@acme.com.',
    'We provide reasonable accommodation to people with disabilities. To request one, email your application details to talent@acme.com.',
    'If you suspect a recruiting scam, please contact us at recruitingteam@acme.com',
    'Acme never requests payment. Report suspicious job offers to talent@acme.com.',
    'Our recruiters only contact you from @acme.com or careers@acme.com about your application.',
    'All genuine offers and applications come from careers@acme.com.',
    'Please verify any application request with jobs@acme.com',
    'We will communicate via our @acme.com address and notification@smartrecruiters.com regarding your application.',
    'For questions about how we process your application, write to privacy@acme.com.',
    'To delete your application data, email people@acme.com.',
    'For any queries regarding your application, reach out to careers@acme.com.',
    'If you experience any difficulties applying, please contact recruitment@acme.com.',
    'Trouble submitting your resume? Email jobs@acme.com',
    'Do not send your resume to careers@acme.com, apply on this page.',
    'Resumes sent to jobs@acme.com will not be considered.',
    'We do not accept applications by email. For help write to jobs@acme.com.',
    'Send your resume to jobs@acme.com. This address is only for accommodation requests.',
    'Agencies: unsolicited resumes sent to jobs@acme.com become our property.',
    'Recruitment agencies should send profiles to vendors@acme.com',
    'Send your CV to no-reply@acme.com',
    'Send your CV to accommodations@acme.com',
    'Share your resume at candidate_accessibility@acme.com',
    'Submit your application to recruitment-fraud@acme.com',
    'Press: send applications for media passes to press@acme.com',
    'Contact us at hello@acme.com',
    'careers@acme.com',
    'Our customers send resumes through our product. Reach us: team@acme.com',
    'To apply send your resume to name@example.com',
  ];
  for (const text of no) assert.equal(extractApplyEmail(text), null, text);
  for (const e of ['privacy@a.com', 'dpo@a.com', 'eeo.team@a.com', 'support@a.com', 'jobs.accommodations@a.com', 'requestaccommodation@a.com', 'candidateaccommodations@a.com', 'legal@a.com', 'security@a.com', 'media@a.com', 'x@example.com']) assert.equal(isUsableApplyAddress(e), false, e);
  assert.equal(isUsableApplyAddress('hr@a.com'), true);
});

test('application email: a bad address does not hide a good one', () => {
  const r = extractApplyEmail('If you need an accommodation, contact accommodations@acme.com.\n\nAbout the role\nYou will sell.\n\nTo apply, send your resume to hr@acme.com');
  assert.equal(r?.email, 'hr@acme.com');
});

// ---------------------------------------------------------------- years, places, roles, text

test('years of experience', () => {
  const cases: [string, string, number | null, number | null][] = [
    ['Analyst', '0-2 years of experience in reporting', 0, 2],
    ['Analyst', 'Experience: 1–4 Years', 1, 4],
    ['Developer', '2+ yrs of experience with React', 2, null],
    ['Developer', '5+ years of experience overall, including 2+ years with SQL', 5, null],
    ['Developer', 'Minimum three years of relevant experience', 3, null],
    ['Developer', 'Requirements\n6 to 10 Years', 6, 10],
    ['Developer', '8+ years in Product Operations', 8, null],
    ['Support', 'Freshers can apply', 0, null],
    ['Support', '1-3 years of experience. Freshers are welcome.', 0, 3],
    ['Support', 'We are not looking for freshers.', null, null],
    ['Sales Intern', 'Duration: 3-6 months', 0, 1],
    ['Accountant - 1 -2 Years of Experience', 'B.Com', 1, 2],
    ['Cook', '6 months of experience in a kitchen', 0.5, null],
    ['Engineer', 'For over 37 years, Acme has grown. A 4 years degree. Age 18 years.', null, null],
    ['Senior Engineer', 'Build things', 4, null],
    ['Director of Sales', 'Lead', 10, null],
    ['Relationship Manager', 'Meet clients', null, null],
    ['Junior Designer', 'Design', 0, null],
  ];
  for (const [title, text, min, max] of cases) assert.deepEqual(parseYears(title, text), { min, max }, `${title}: ${text}`);
});

test('Indian places and customer cities', () => {
  for (const p of ['Bengaluru', 'Bangalore, KA', 'Remote - India', 'Gurgaon', 'Tamil Nadu', 'Delhi NCR']) assert.ok(isIndianPlace(p), p);
  for (const p of ['Indianapolis, Indiana', 'Hyderabad, Pakistan', 'London', 'Remote', 'Remote - US', 'Singapore']) assert.ok(!isIndianPlace(p), p);
  assert.equal(placeFits('Bangalore, India', false, ['Bengaluru'], false), 'city');
  assert.equal(placeFits('Gurugram', false, ['Gurgaon'], false), 'city');
  assert.equal(placeFits('Noida', false, ['Delhi NCR'], false), 'city');
  assert.equal(placeFits('Delhi NCR', false, ['Noida'], false), 'city');
  assert.equal(placeFits('Pune', false, ['Mumbai'], true), null);
  assert.equal(placeFits('Pune', true, ['Mumbai'], true), 'remote');
  assert.equal(placeFits('Pune', true, ['Mumbai'], false), null);
  assert.equal(placeFits('India', false, ['Mumbai'], false), 'country');
  assert.equal(placeFits('Pune', false, [], false), 'country');
  assert.equal(placeFits('Pune', false, ['Anywhere in India'], false), 'country');
  assert.equal(placeFits('Pune', true, ['Remote'], false), 'remote');
});

test('role similarity uses synonyms and keeps different work apart', () => {
  const near: [string, string][] = [['Software Engineer', 'SDE I - Backend'], ['Software Developer', 'Java Developer'], ['Data Analyst', 'MIS Executive'], ['Data Analyst', 'Business Intelligence Analyst'], ['Digital Marketing Executive', 'SEO Associate'], ['Business Development Executive', 'Inside Sales Representative'], ['Customer Support', 'Customer Success Associate'], ['HR Executive', 'Talent Acquisition Intern'], ['Accountant', 'Accounts Payable Analyst']];
  const far: [string, string][] = [['Software Engineer', 'Sales Executive'], ['Data Analyst', 'Commis Chef'], ['Digital Marketing Executive', 'Backend Engineer'], ['HR Executive', 'Civil Engineer'], ['Graphic Designer', 'Accountant'], ['Operations Executive', 'Software Engineer']];
  for (const [a, b] of near) assert.ok(roleSimilarity(a, b) >= 0.6, `${a} / ${b}`);
  for (const [a, b] of far) assert.ok(roleSimilarity(a, b) < 0.6, `${a} / ${b}: ${roleSimilarity(a, b)}`);
});

test('HTML becomes plain text without markup or scripts', () => {
  assert.equal(htmlToText('&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;/ul&gt;'), 'Hi & bye\n\n- One');
  assert.ok(!/script|alert|onerror|</i.test(htmlToText('<script>alert(1)</script>Hi<img src=x onerror="alert(1)">&lt;img src=x onerror=alert(1)&gt;')));
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('https://a.com/x'), 'https://a.com/x');
});

// ---------------------------------------------------------------- feeds

test('Greenhouse: keeps Indian jobs, drops others and very senior ones', async () => {
  const { f, urls } = serve({ 'boards/acme/jobs': { jobs: [
    { id: 1, title: 'Support Associate', location: { name: 'Bengaluru, India' }, absolute_url: 'https://x.io/1', content: '&lt;p&gt;0-2 years of experience&lt;/p&gt;', first_published: '2026-12-01T00:00:00Z' },
    { id: 2, title: 'Support Associate', location: { name: 'London' }, absolute_url: 'https://x.io/2', content: '' },
    { id: 3, title: 'Architect', location: { name: 'Pune' }, absolute_url: 'https://x.io/3', content: '16+ years of experience' },
    { id: 4, title: 'Join our Talent Community', location: { name: 'Pune' }, absolute_url: 'https://x.io/4', content: '' },
    { id: 5, title: 'Analyst', location: { name: 'Pune' }, absolute_url: 'javascript:alert(1)', content: '' },
  ] } });
  const r = await fetchBoard({ ats: 'greenhouse', slug: 'acme', name: 'Acme Ltd' }, f);
  assert.ok(urls[0].startsWith('https://boards-api.greenhouse.io/v1/boards/acme/jobs'));
  assert.equal(r.complete, true);
  assert.deepEqual(r.jobs.map((j) => j.source_id), ['1']);
  assert.deepEqual({ s: r.jobs[0].source, c: r.jobs[0].company_key, min: r.jobs[0].min_years, max: r.jobs[0].max_years, d: r.jobs[0].description }, { s: 'greenhouse:acme', c: 'acmeltd', min: 0, max: 2, d: '0-2 years of experience' });
});

test('Lever, Ashby, Recruitee and Workable answers are read', async () => {
  const { f } = serve({
    'api.lever.co/v0/postings/acme': [{ id: 'a', text: 'Sales Executive', country: 'IN', workplaceType: 'remote', categories: { location: 'HQ', allLocations: ['HQ'] }, descriptionPlain: 'Sell.', lists: [{ text: 'How to apply', content: '<li>Send your resume to hr@acme.in</li>' }], hostedUrl: 'https://jobs.lever.co/acme/a', createdAt: 1790000000000 }],
    'api.ashbyhq.com': { jobs: [{ id: 'b', title: 'Data Analyst', location: 'Remote', isRemote: true, workplaceType: 'Remote', isListed: true, address: { postalAddress: { addressCountry: 'India' } }, descriptionPlain: 'Look at data', jobUrl: 'https://jobs.ashbyhq.com/a/b' }, { id: 'c', title: 'Hidden', isListed: false, location: 'Pune', jobUrl: 'https://x.io' }] },
    'acme.recruitee.com': { offers: [{ id: 9, title: 'Tester', location: 'Chennai', country_code: 'IN', description: '<p>Test</p>', requirements: '<p>1 year of experience</p>', careers_url: 'https://acme.recruitee.com/o/tester', company_name: 'Acme', published_at: '2026-12-23 08:07:27 UTC' }] },
    'workable.com': { name: 'Acme', jobs: [{ shortcode: 'Z1', title: 'Clerk', city: 'Pune', country: 'India', url: 'https://apply.workable.com/j/Z1', description: '<p>Files</p>' }] },
  });
  const lever = (await fetchBoard({ ats: 'lever', slug: 'acme', name: 'Acme' }, f)).jobs[0];
  assert.deepEqual([lever.location, lever.remote, lever.apply_email], ['HQ, India', true, 'hr@acme.in']);
  const ashby = await fetchBoard({ ats: 'ashby', slug: 'acme', name: 'Acme' }, f);
  assert.deepEqual(ashby.jobs.map((j) => [j.source_id, j.remote]), [['b', true]]);
  const rec = (await fetchBoard({ ats: 'recruitee', slug: 'acme', name: '' }, f)).jobs[0];
  assert.deepEqual([rec.company, rec.min_years, rec.posted_at], ['Acme', 1, '2026-12-23T08:07:27.000Z']);
  assert.equal((await fetchBoard({ ats: 'workable', slug: 'acme', name: '' }, f)).jobs[0].company, 'Acme');
});

test('SmartRecruiters: reads every page, then the text of one job', async () => {
  const post = (id: number) => ({ id: String(id), name: 'Associate', company: { name: 'Acme' }, location: { city: 'Pune', country: 'in', fullLocation: 'Pune, MH, India' }, experienceLevel: { id: 'entry_level' }, releasedDate: '2026-12-01T00:00:00Z' });
  const { f, urls } = serve({
    'offset=0': { totalFound: 101, content: Array.from({ length: 100 }, (_, i) => post(i)) },
    'offset=100': { totalFound: 101, content: [post(100)] },
    'postings/7': { active: true, postingUrl: 'https://jobs.smartrecruiters.com/acme/7-x', jobAd: { sections: { jobDescription: { text: '<p>Do work</p>' }, qualifications: { text: '1-2 years of experience' } } } },
    'postings/8': { active: true, jobAd: { sections: { qualifications: { text: '16+ years of experience' } } } },
  });
  const r = await fetchBoard({ ats: 'smartrecruiters', slug: 'acme', name: '' }, f);
  assert.equal(r.jobs.length, 101);
  assert.equal(urls.length, 2);
  assert.equal(r.jobs[0].description, undefined);
  const d = await smartRecruitersDetail('smartrecruiters:acme', '7', 'Associate', f);
  assert.ok(typeof d === 'object' && d.min_years === 1 && d.max_years === 2 && d.description!.includes('Do work'));
  assert.equal(await smartRecruitersDetail('smartrecruiters:acme', '8', 'Associate', f), 'skip');
  assert.equal(await smartRecruitersDetail('smartrecruiters:acme', '9', 'Associate', f), 'gone');
});

test('a broken feed is an error, never an empty list', async () => {
  for (const bad of [json({}), json({ jobs: null }), new Response('<html>', { status: 200 }), json({}, 500), json({}, 429)]) {
    await assert.rejects(fetchBoard({ ats: 'greenhouse', slug: 'acme', name: '' }, serve({ greenhouse: bad }).f));
  }
});

test('Adzuna stays off without a commercial licence', async () => {
  const env = { ADZUNA_APP_ID: 'x', ADZUNA_APP_KEY: 'y' } as unknown as NodeJS.ProcessEnv;
  assert.equal(isAdzunaEnabled(env), false);
  assert.equal(allBoards(env).boards.some((b) => b.ats === 'adzuna'), false);
  assert.equal(allBoards({ ...env, ADZUNA_COMMERCIAL_LICENCE: 'true' }).boards.some((b) => b.ats === 'adzuna'), true);
});

test('board list: built in, unique, and extended by JOB_BOARDS', () => {
  assert.ok(BUILT_IN_BOARDS.length >= 60);
  assert.equal(new Set(BUILT_IN_BOARDS.map((b) => `${b.ats}:${b.slug.toLowerCase()}`)).size, BUILT_IN_BOARDS.length);
  assert.ok(BUILT_IN_BOARDS.every((b) => b.name));
  const r = parseBoards('greenhouse:acme, lever:acme=Acme Ltd,nope:acme,ashby:../x,adzuna:x');
  assert.deepEqual(r.boards, [{ ats: 'greenhouse', slug: 'acme', name: '' }, { ats: 'lever', slug: 'acme', name: 'Acme Ltd' }]);
  assert.equal(r.bad.length, 3);
});

// ---------------------------------------------------------------- matching

const NOW = new Date('2026-12-24T10:00:00Z');
const wants: Wants = { roles: ['Data Analyst'], locations: ['Bengaluru'], remote_ok: true, experience_years: 0, excluded_companies: [] };
const campaign = { ...wants, id: 'c', target: 400 } as Campaign;
let n = 0;
const job = (o: Partial<PoolJob> = {}): PoolJob => {
  n++;
  return { id: `j${n}`, source: 's', title: `Data Analyst ${n}`, company: `Co ${n}`, company_key: `co${n}`, location: 'Bengaluru', remote: false, min_years: 0, max_years: 2, apply_url: 'https://x.io', apply_email: null, posted_at: NOW.toISOString(), created_at: NOW.toISOString(), ...o };
};
const match = (o: Partial<SeenMatch>): SeenMatch => ({ id: randomUUID(), job_id: randomUUID(), company_key: 'zz', channel: 'link', status: 'ready', to_email: null, shown_on: null, created_at: NOW.toISOString(), sent_at: null, ...o });

test('rules: role, city, years, excluded companies, a way to apply', () => {
  assert.ok(ruleScore(wants, job(), NOW)! > 60);
  assert.equal(ruleScore(wants, job({ title: 'Chef' }), NOW), null);
  assert.equal(ruleScore(wants, job({ location: 'Pune' }), NOW), null);
  assert.equal(ruleScore(wants, job({ min_years: 2 }), NOW), null);
  assert.equal(ruleScore({ ...wants, experience_years: 5 }, job(), NOW), null);
  const senior = { ...wants, experience_years: 9 };
  assert.equal(ruleScore(senior, job({ min_years: 1, max_years: null }), NOW), null, 'too junior');
  assert.ok(ruleScore(senior, job({ min_years: 8, max_years: null }), NOW));
  assert.ok(ruleScore(senior, job({ min_years: null, max_years: null }), NOW), 'a job that names no years');
  assert.equal(ruleScore(wants, job({ apply_url: null }), NOW), null);
  assert.equal(ruleScore({ ...wants, excluded_companies: ['Paytm'] }, job({ company: 'Paytm Payments', company_key: 'paytmpayments' }), NOW), null);
  assert.equal(isExcluded(['Ola'], { company: 'Olark', company_key: 'olark' }), false);
});

test('plan: email only with an address, one email per company in 14 days, blocked addresses', () => {
  const pool = [job({ apply_email: 'a@x.com' }), job(), job({ apply_email: 'no@x.com' }), job({ apply_email: 'b@y.com', company_key: 'recent' }), job({ apply_email: 'c@y.com', company_key: 'old' }), job({ apply_email: 'd@z.com', company_key: 'recent', apply_url: null })];
  const days = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
  const plan = new Plan(campaign, [match({ channel: 'email', status: 'sent', company_key: 'recent', sent_at: days(5), to_email: 'q@y.com' }), match({ channel: 'email', status: 'sent', company_key: 'old', sent_at: days(20), to_email: 'w@y.com' })], pool, new Set(['no@x.com']), NOW);
  assert.deepEqual(pool.map((j) => plan.channelFor(j)), ['email', 'link', 'link', 'link', 'email', null]);
  plan.add(pool[0], 'email');
  assert.equal(plan.channelFor(pool[0]), null);
  assert.equal(plan.channelFor(job({ apply_email: 'A@x.com', apply_url: null })), null, 'same address twice');
});

test('plan: 40 links a day, a buffer of 60 emails, and never more than the target', () => {
  const today = istDate(NOW);
  const links = Array.from({ length: 39 }, () => match({ shown_on: today, status: 'applied' }));
  const p = new Plan(campaign, links, [], new Set(), NOW);
  assert.deepEqual([p.needLinks, p.needEmails, p.used], [LINKS_PER_DAY - 39, EMAIL_BUFFER, 39]);
  p.add(job(), 'link');
  assert.equal(p.needLinks, 0);
  assert.equal(p.channelFor(job()), null);

  const full = new Plan({ ...campaign, target: 45 }, [...links.map((m) => ({ ...m, shown_on: '2026-12-01' })), ...Array.from({ length: 5 }, () => match({ channel: 'email', to_email: `${randomUUID()}@x.com` }))], [], new Set(), NOW);
  assert.deepEqual([full.room, full.needLinks, full.needEmails], [1, 1, 1]);
  // Rows that only say "the AI said no" are not deliveries
  assert.equal(new Plan(campaign, [match({ status: 'skipped' })], [], new Set(), NOW).used, 0);
  assert.equal(new Plan(campaign, [match({ status: 'skipped', shown_on: today })], [], new Set(), NOW).used, 1);
});

test('plan: one big employer cannot fill the day, and the same post is shown once', () => {
  const same = Array.from({ length: 30 }, (_, i) => job({ company_key: 'big', title: `Data Analyst ${i} x` }));
  const p = new Plan(campaign, [], same, new Set(), NOW);
  let taken = 0;
  for (const j of same) if (p.channelFor(j) === 'link') { p.add(j, 'link'); taken++; }
  assert.equal(taken, 5);
  const twin = [job({ title: 'Data Analyst', company_key: 'k' }), job({ title: 'Data Analyst', company_key: 'k' })];
  assert.equal(new Plan(campaign, [], twin, new Set(), NOW).shortlist(twin, 20).length, 1);
});

test('the day changes at midnight in India', () => {
  assert.equal(istDate(new Date('2026-12-24T18:29:00Z')), '2026-12-24');
  assert.equal(istDate(new Date('2026-12-24T18:31:00Z')), '2026-12-25');
});

// ---------------------------------------------------------------- import and resume

test('CSV import: quotes, line numbers and clear reasons', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, ""y""\nz",2\n\n3,4').map((r) => [r.line, r.cells]), [[1, ['a', 'b']], [2, ['x, "y"\nz', '2']], [5, ['3', '4']]]);
  const csv = ['title,company,location,email,url,source_note,description', 'Clerk,Acme,Pune,hr@acme.in,,Acme careers page 24 Dec,"0-1 years of experience, Excel"', 'Clerk,Acme,Pune,hr2@acme.in,,,x', 'Clerk,Acme,Pune,,,,', ',Acme,Pune,,https://a.in,,', 'Clerk,Acme,Pune,,javascript:alert(1),,', 'Clerk,Acme,Pune,privacy@acme.in,,Acme site page,', 'Driver,Beta,Delhi,,https://b.in/j,,', 'Driver,Beta,Delhi,,https://b.in/j,,'].join('\n');
  const r = readImport(csv);
  assert.deepEqual(r.rows.map((x) => x.line), [2, 8]);
  assert.deepEqual(r.skipped.map((x) => x.line), [3, 4, 5, 6, 7, 9]);
  assert.match(r.skipped[0].reason, /source_note/);
  assert.equal(r.rows[0].row.email_evidence, 'Added by admin. Source: Acme careers page 24 Dec');
  assert.equal(r.rows[0].row.max_years, 1);
  assert.match(readImport('name,firm\na,b').error!, /title, company/);
});

/** A tiny one-page PDF with real text */
function pdf(text: string): Uint8Array {
  const stream = `BT /F1 10 Tf 20 700 Td 12 TL ${text.match(/.{1,80}(?:\s|$)/g)!.map((l) => `(${l.replace(/[()\\]/g, '')}) Tj T*`).join(' ')} ET`;
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`];
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return p; });
  const x = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(out);
}

test('resume text: reads a PDF and explains files it cannot read', async () => {
  const words = 'Asha Rao is a commerce graduate who built sales reports in Excel and handled customer calls during a six month internship at a small shop in Pune. ';
  const text = await extractResumeText(pdf(words.repeat(2)), 'cv.pdf');
  assert.match(text, /commerce graduate/);
  await assert.rejects(extractResumeText(pdf('scan '), 'cv.pdf'), /could not read any text/);
  await assert.rejects(extractResumeText(new TextEncoder().encode('%PDF-1.4 broken'), 'cv.pdf'), /could not/);
  await assert.rejects(extractResumeText(new TextEncoder().encode('hello'), 'cv.txt'), /PDF or Word/);
  await assert.rejects(extractResumeText(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'cv.doc'), /old Word file/);
  await assert.rejects(extractResumeText(new Uint8Array(), 'cv.pdf'), /empty/);
});

test('resume text: reads a Word file and stops one that unpacks to something huge', async () => {
  const JSZip = (await import('jszip')).default;
  const docx = async (body: string) => {
    const z = new JSZip();
    z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
    return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  };
  const line = '<w:p><w:r><w:t>Asha Rao is a commerce graduate who built sales reports in Excel and handled customer calls.</w:t></w:r></w:p>';
  assert.match(await extractResumeText(await docx(line.repeat(3)), 'cv.docx'), /commerce graduate/);
  const bomb = await docx('<w:p/>'.repeat(5_000_000));
  assert.ok(bomb.length < 1024 * 1024);
  await assert.rejects(extractResumeText(bomb, 'cv.docx'), /too long for a resume/);
});

// ---------------------------------------------------------------- whole run on the local test database

const dbReady = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('localhost') && process.env.SUPABASE_SERVICE_ROLE_KEY);
const cleanup: (() => Promise<unknown>)[] = [];
after(async () => {
  for (const c of cleanup.reverse()) await c();
});

test('database: fetch, match, write, close, and two runs at once', { skip: dbReady ? false : 'needs the local test database' }, async () => {
  const { createAdminSupabase } = await import('../src/lib/supabase/server');
  const { runTick, LOW_MATCH } = await import('../src/lib/jobs/tick');
  const { importJobs } = await import('../src/lib/jobs/import');
  const db = createAdminSupabase()!;
  const tag = randomUUID().slice(0, 8);
  const board = { ats: 'greenhouse' as const, slug: `t${tag}`, name: '' };
  const source = `greenhouse:${board.slug}`;

  const signup = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, { method: 'POST', body: JSON.stringify({ email: `jobs-${tag}@test.local`, password: 'x', data: { full_name: 'Asha Rao' } }) }).then((r) => r.json());
  const userId = signup.user.id as string;
  const ful = await db.from('service_fulfillments').insert({ user_id: userId, service_type: 'auto_apply_400' }).select('id').single();
  assert.equal(ful.error, null);
  const camp = await db.from('campaigns').insert({ user_id: userId, fulfillment_id: ful.data!.id, status: 'setup', roles: ['Data Analyst'], locations: ['Pune'], resume_path: 'x', resume_text: 'Asha Rao. Data analyst intern at Zed Mart. Excel and SQL reports.', resume_approved_at: new Date().toISOString(), answers: { phone: '9000000000', notice_period: '15 days' } }).select('id').single();
  assert.equal(camp.error, null);
  const cid = camp.data!.id as string;
  assert.equal((await db.from('gmail_connections').insert({ user_id: userId, gmail_address: `jobs-${tag}@gmail.com` })).error, null);
  cleanup.push(async () => {
    await db.from('job_matches').delete().eq('campaign_id', cid);
    await db.from('campaigns').delete().eq('id', cid);
    await db.from('service_fulfillments').delete().eq('id', ful.data!.id);
    await db.from('jobs').delete().eq('source', source);
    await db.from('jobs').delete().eq('source', '_board').eq('source_id', source);
    await db.from('jobs').delete().eq('source', '_campaign').eq('source_id', cid);
    await db.from('jobs').delete().eq('source', 'admin').like('company', `Import ${tag}%`);
  });

  const post = (id: number, extra = '', title = `Data Analyst ${id}`) => ({ id, title, company_name: `Firm ${tag} ${id}`, location: { name: 'Pune, India' }, absolute_url: `https://x.io/${id}`, content: `0-2 years of experience with Excel. ${extra}`, first_published: '2026-12-20T00:00:00Z' });
  let feed: unknown = { jobs: [post(1, `Send your resume to hr1-${tag}@firm.in`), post(2), post(3, 'LOWFIT'), post(4, '', 'Pastry Chef')] };
  let calls = 0;
  const f = (async () => { calls++; return feed instanceof Response ? feed.clone() : json(feed); }) as unknown as Fetch;
  const middle = `I am applying for the Data Analyst role at your company. As a data analyst intern at Zed Mart, I prepared reports in Excel and SQL, and that is close to the daily work you describe in the post. I checked the numbers before sharing them and kept the files easy for others to read. The role interests me because it would let me keep working with data and learn from an experienced team. I would be glad to talk about how I can help your team with its reports.`;
  // Jobs of other people's tests may be in the shared table: say no to everything that is not ours
  const ask = async (i: { schema: Record<string, unknown>; prompt: string }): Promise<unknown> => {
    const props = i.schema.properties as Record<string, unknown>;
    const blocks = i.prompt.split(/^Job \d+$/m).slice(1);
    if (props.scores) return { scores: blocks.map((b, k) => ({ job: k + 1, score: b.includes(`Firm ${tag}`) && !b.includes('LOWFIT') ? 80 : 20, reason: 'Your Excel work fits.' })) };
    if (props.body) return { body: middle };
    return { jobs: blocks.map((_, k) => ({ job: k + 1, why: 'I want this role because it is about working with data and clear reports every day.', experience: 'I made Excel and SQL reports as a data analyst intern at Zed Mart.' })) };
  };
  const opts = { db, fetch: f, ask, boards: [board], onlyCampaigns: [cid], budgetMs: 40_000, emails: true };

  // Two runs at the same moment
  const both = await Promise.all([runTick(opts), runTick(opts)]);
  assert.equal(calls, 1, 'one of the two runs reads the board');
  assert.equal(both[0].fetched + both[1].fetched, 4);
  // Matching ran next to the first fetch, so give it one more turn
  await db.from('jobs').update({ last_seen_at: new Date(0).toISOString() }).eq('source', '_campaign').eq('source_id', cid);
  const again = await Promise.all([runTick(opts), runTick(opts)]);
  assert.deepEqual([...both, ...again].flatMap((r) => r.notes).filter((x) => !/^Read /.test(x)), []);

  const mine = (await db.from('job_matches').select('*, jobs!inner(source, source_id)').eq('campaign_id', cid).eq('jobs.source', source)).data! as Record<string, any>[];
  const by = (id: string) => mine.find((m) => m.jobs.source_id === id)!;
  assert.equal(mine.length, 3, 'the chef job is never looked at');
  assert.deepEqual([by('1').channel, by('1').status, by('1').to_email, by('1').subject], ['email', 'ready', `hr1-${tag}@firm.in`, 'Application for Data Analyst 1: Asha Rao']);
  assert.match(by('1').body, /My resume is attached\.\n\nRegards,\nAsha Rao\n9000000000$/);
  assert.deepEqual([by('2').channel, by('2').status, by('2').shown_on, by('2').answers.length], ['link', 'ready', istDate(new Date()), 3]);
  assert.deepEqual([by('3').status, by('3').error, by('3').shown_on], ['skipped', LOW_MATCH, null]);

  // A failed fetch closes nothing
  const due = () => db.from('jobs').update({ last_seen_at: new Date(0).toISOString() }).eq('source', '_board').eq('source_id', source);
  const open = async () => (await db.from('jobs').select('source_id').eq('source', source).eq('closed', false).order('source_id')).data!.map((r) => r.source_id);
  for (const bad of [json({}, 500), json({ nothing: 1 })]) {
    feed = bad;
    await due();
    const r = await runTick({ ...opts, ask: null });
    assert.ok(r.notes.some((x) => x.includes('did not answer')));
    assert.ok(r.notes.some((x) => x.includes('ANTHROPIC_API_KEY')));
    assert.deepEqual(await open(), ['1', '2', '3', '4']);
  }
  // A good one closes what is gone, and the waiting email for it is taken back
  feed = { jobs: [post(2)] };
  await due();
  await runTick({ ...opts, ask: null });
  assert.deepEqual(await open(), ['2']);
  await db.from('jobs').update({ last_seen_at: new Date(0).toISOString() }).eq('source', '_campaign').eq('source_id', cid);
  await runTick(opts);
  assert.equal((await db.from('job_matches').select('status').eq('id', by('1').id).single()).data!.status, 'skipped');

  const csv = `title,company,email,source_note\nClerk,Import ${tag},hr-${tag}@imp.in,Their careers page`;
  assert.deepEqual(await importJobs(db, csv), { added: 1, skipped: [] });
  assert.equal((await importJobs(db, csv)).added, 0);
});

test('rules alone: only jobs that clearly fit, with the reason in words', async () => {
  const { fitOf, wantsFrom } = await import('../src/lib/jobs/fit');
  const { ruleReason } = await import('../src/lib/jobs/match');
  const w = wantsFrom('Accountant, Finance Manager', 'Pune, Remote', '6–9 years');
  assert.deepEqual([w.roles, w.locations, w.experience_years], [['Accountant', 'Finance Manager'], ['Pune'], 6]);
  const job = (id: string, x: object) => ({ id, source: 's', title: 'Senior Accountant', company: `Co ${id}`, company_key: `co${id}`, location: 'Pune, India', remote: false, min_years: 5, max_years: 8, apply_url: 'https://x.io/1', apply_email: null, posted_at: null, created_at: '2026-12-01T00:00:00Z', ...x });
  const pool = [
    job('1', {}),
    job('2', { title: 'Backend Developer' }),
    job('3', { location: 'Tiruppur, TN, India' }),
    job('4', { location: 'India', min_years: null, max_years: null }),
    job('5', { min_years: 0, max_years: 1 }),
    job('6', { apply_url: null, apply_email: 'hr@x.in' }),
    ...Array.from({ length: 30 }, (_, i) => job(`7${i}`, { company_key: 'big', title: `Accountant ${i}` })),
  ] as never[];
  const fit = fitOf(w, pool);
  assert.equal(fit.count, 2 + MAX_PER_COMPANY);
  assert.equal(new Set(fit.examples.map((e) => e.company)).size, fit.examples.length);
  assert.equal(ruleReason(w, pool[0]), 'Close to Accountant. In a city you chose. Asks for 5 to 8 years.');
  assert.match(ruleReason(w, pool[3]), /Somewhere in India\. The post does not clearly say/);
  assert.equal(fitOf(wantsFrom('', 'Pune', 'x'), pool).count, 0);
});

test('rules alone: a nurse is not offered clinical marketing', async () => {
  const { clearlyFits } = await import('../src/lib/jobs/roles');
  for (const [role, title, yes] of [
    ['Nurse', 'Clinical Marketing Manager', false],
    ['Nurse', 'Nursing Supervisor', true],
    ['Teacher', 'SAP Warehouse SME', false],
    ['Mechanical Engineer', 'D365 SCM Functional, Manufacturing', false],
    ['Mechanical Engineer', 'Senior Mechanical Design Engineer', true],
    ['Accountant', 'Internal Audit Manager', true],
    ['Backend Developer', 'Member of Technical Staff', true],
    ['Accountant', 'Key Accounts Manager II', false],
    ['Accountant', 'Accounts Executive', true],
  ] as const) assert.equal(clearlyFits([role], title), yes, `${role}: ${title}`);
});
