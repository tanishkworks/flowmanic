import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import JSZip from 'jszip';
import { checkResume, matchJob, openResume, type ResumeText } from '../src/lib/resume-check';
import { bulletPoints, hasFigure } from '../src/lib/resume-check/checks';
import { columnLines, splitRowShare } from '../src/lib/resume-check/layout';
import { headingKind } from '../src/lib/resume-check/profile';
import { readWordXml } from '../src/lib/resume-check/read';

const good = `Asha Rao\nPune | asha@example.com | +91 98765 43210\nEducation\nB.Tech in Computer Science, Example College, 2026\nSkills\nJava, SQL\nProjects\nLibrary app\n` +
  ['Built', 'Tested', 'Designed', 'Wrote', 'Measured', 'Fixed'].map((v, i) => `• ${v} a module that serves ${i + 20} readers a day in the college library, using Java and SQL on a shared computer lab server`).join('\n');
const r = (text: string, extra: Partial<ResumeText> = {}): ResumeText => ({ kind: 'pdf', text, pages: 1, splitRows: 0, ...extra });
const open = (x: ResumeText) => checkResume(x).findings.filter((f) => f.level !== 'ok').map((f) => f.id);

test('a clean resume has nothing to fix and gets 100', () => {
  assert.deepEqual(open(r(good)), []);
  assert.equal(checkResume(r(good)).score, 100);
});
test('the parts shown always add up to the score', () => {
  for (const x of [r(good), r(good, { splitRows: 1 }), r(`${good}\n• Worked on the website`, { pages: 4 }), r(good.replace('+91 98765 43210', ''))]) {
    const rep = checkResume(x);
    assert.equal(rep.groups.reduce((a, g) => a + g.got, 0), rep.score);
    assert.equal(rep.groups.reduce((a, g) => a + g.points, 0), 100);
  }
});
test('a picture-only file is reported alone with no points', () => {
  assert.deepEqual(open(r('')), ['no-text']);
  assert.equal(checkResume(r('')).score, 0);
});
test('phone formats used in India are recognised, a year range is not', () => {
  for (const p of ['9876543210', '+91-9876543210', '98765 43210', '98765-43210', '+91 987 654 3210']) assert.ok(!open(r(good.replace('+91 98765 43210', p))).includes('phone'), p);
  assert.ok(open(r(good.replace('+91 98765 43210', '2022 - 2026'))).includes('phone'));
});
test('weak openings, icons, length, private details and spelling are reported', () => {
  const f = open(r(`${good}\n• Worked on the website\n\uE0B0 mail\nDate of Birth: 01/01/2003\nRecieved a prize`, { pages: 4 }));
  for (const id of ['weak', 'icons', 'length', 'private', 'spelling']) assert.ok(f.includes(id), id);
});
test('an Aadhaar number is urgent', () => assert.equal(checkResume(r(`${good}\nAadhaar No: 1234 5678 9012`)).findings.find((f) => f.id === 'private')?.level, 'fix'));
test('version numbers and years are not figures', () => {
  for (const t of ['Used HTML5 and CSS3 for the page', 'Interned in Jun 2025', 'Stored files in S3', 'Wrote it in Python 3']) assert.equal(hasFigure(t), false, t);
  for (const t of ['Trained 30 students', 'Cut costs by 12%', 'Raised ₹2 lakh', 'Led a team of four', 'Over 1,200+ users']) assert.equal(hasFigure(t), true, t);
});
test('headings are recognised in the forms people use', () => {
  const cases: [string, string | null][] = [
    ['EDUCATION:', 'education'], ['Academic Qualification', 'education'], ['E D U C A T I O N', 'education'], ['Technical Skills', 'skills'], ['Skills & Tools', 'skills'],
    ['Work Experience', 'experience'], ['Internships', 'experience'], ['Academic Projects', 'projects'], ['Career Objective', 'summary'], ['Achievements and Awards', 'achievements'], ['My Journey', null], ['Built a skills app', null],
  ];
  for (const [t, k] of cases) assert.equal(headingKind(t), k, t);
});
test('job match splits required from nice to have', () => {
  const m = matchJob(r(good), 'Java Developer\nRequirements\n- Java, SQL and Docker\n- 3+ years of experience\n- B.Tech\nGood to have\n- AWS\n- Knowledge of QlikSense');
  const by = Object.fromEntries(m.skills.map((s) => [s.name, s]));
  assert.equal(by.Java.where, 'used');
  assert.equal(by.Docker.where, null);
  assert.equal(by.Docker.extra, false);
  assert.equal(by.AWS.extra, true);
  assert.equal(m.percent, 57);
  assert.equal(m.years, 3);
  assert.equal(m.degree?.found, true);
  assert.deepEqual(m.title, { text: 'Java Developer', found: false });
  assert.deepEqual(m.others, ['QlikSense']);
});
test('job match respects similar names and counts a skill once per mention', () => {
  const m = matchJob(r('JavaScript, C++, ReactJS, MS Excel'), 'Need Java, C++, React.js, Excel and SQL. JavaScript too. Good communication skills. SQL again.');
  assert.deepEqual(m.skills.filter((s) => s.where).map((s) => s.name).sort(), ['C++', 'Excel', 'JavaScript', 'React']);
  assert.deepEqual(m.skills.filter((s) => !s.where).map((s) => [s.name, s.asked]).sort(), [['Java', 1], ['SQL', 2]]);
  assert.deepEqual(m.general, ['Communication Skills']);
});
test('what a company says about itself is not taken for a required skill', () => {
  const m = matchJob(r(good), 'Business Analyst\nAbout Example Pay\nWe build payroll and equity research tools and we will be hiring.\nRequirements\n- SQL and Tableau\nBenefits\n- Photoshop classes');
  assert.deepEqual(m.skills.map((s) => s.name).sort(), ['SQL', 'Tableau']);
  assert.equal(m.degree, null);
});
test('dates on the right are not a second column', () => {
  const items = Array.from({ length: 20 }, (_, i) => [{ str: 'Company name here', x: 40, y: i * 14, width: 120 }, { str: 'Jan 2026', x: 500, y: i * 14, width: 50 }]).flat();
  assert.ok(splitRowShare(items, 595) < 0.3);
});
test('two columns that do not share baselines are found', () => {
  const items = Array.from({ length: 18 }, (_, i) => [{ str: 'Selenium', x: 30, y: i * 14, width: 60 }, { str: 'Built an attendance app for the lab', x: 200, y: i * 15 + 5, width: 300 }]).flat();
  assert.ok(splitRowShare(items, 595) >= 0.5);
});
test('a normal one-column page is not flagged', () => {
  assert.equal(splitRowShare(Array.from({ length: 30 }, (_, i) => ({ str: 'x', x: 40, y: i * 14, width: i % 5 ? 420 : 70 })), 595), 0);
});
test('a left column does not hide how lines on the right begin', () => {
  const at = (str: string, x: number, y: number) => ({ str, x, y, width: str.length * 5 });
  assert.deepEqual(columnLines([at('SKILLS', 40, 700), at('EXPERIENCE', 230, 700), at('SQL', 40, 670), at('\u2022', 230, 670), at('Helped the team', 262, 670), at('test', 340, 670)]), ['SKILLS', 'EXPERIENCE', 'SQL', '\u2022 Helped the team test']);
});

const P = (t: string, pr = '') => `<w:p><w:pPr>${pr}</w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
test('Word bullets, tables, text boxes and pictures are read', () => {
  const cell = (t: string) => `<w:tc>${P(t)}</w:tc>`;
  const w = readWordXml(
    P('R &amp; D') + P('Built it', '<w:numPr><w:ilvl w:val="0"/></w:numPr>') + `<w:tbl><w:tr>${cell('B.Com')}${cell('2026')}${cell('81%')}</w:tr></w:tbl>` +
      `<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${P('a@b.in')}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${P('a@b.in')}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p>`,
  );
  assert.deepEqual(w.rows.map((x) => x.text), ['R & D', '• Built it', 'B.Com   2026   81%', 'a@b.in']);
  assert.deepEqual([w.tables, w.box], [1, ['a@b.in']]);
});
test('contact details that sit in a Word header are found out', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', good.split('\n').filter((l) => !l.includes('@')).map((l) => P(l)).join(''));
  zip.file('word/header1.xml', P('asha@example.com 9876543210'));
  const { resume } = await openResume(await zip.generateAsync({ type: 'uint8array' }), 'a.docx');
  const f = checkResume(resume).findings;
  for (const id of ['aside', 'email', 'phone']) assert.equal(f.find((x) => x.id === id)?.level, 'fix', id);
});
test('the sample PDF shows its known problems', async () => {
  const { resume } = await openResume(new Uint8Array(readFileSync('public/sample-resume.pdf')), 'sample.pdf');
  const rep = checkResume(resume);
  for (const id of ['columns', 'weak', 'spaced', 'spelling', 'private', 'odd-headings', 'filler']) assert.ok(rep.findings.some((f) => f.id === id && f.level !== 'ok'), id);
  assert.equal(rep.profile.name, 'Sample Kulkarni');
  assert.ok(rep.score > 40 && rep.score < 70);
});

test('short lines under a job without bullet marks are counted one by one', () => {
  const row = (text: string, x: number, y: number) => ({ text, page: 1, x, y, w: text.length * 5, size: 11 });
  const rows = [
    row('Asha Rao', 36, 50), row('Pune | asha@example.com | +91 98765 43210 | linkedin.com/in/asharao', 36, 70),
    row('Experience', 36, 100), row('Accounts Intern, Zed Mart   Jun 2024 - Aug 2024', 36, 120),
    row('Entered 1,200 vouchers in Tally Prime with few errors', 66, 140), row('Prepared GST returns for 14 clients every month', 66, 152),
    row('Matched bank statements for 6 firms and wrote to', 66, 164), row('each of them about what was missing', 66, 176),
  ];
  const points = bulletPoints(rows, [{ kind: 'experience', title: 'Experience', from: 2, to: 8 }]);
  assert.deepEqual(points.map((p) => p.rows), [[4], [5], [6, 7]]);
});

test('a city under the name is found when a side column is read first', () => {
  const rows = ['Skills', 'Java', 'SQL', 'Excel', 'HTML', 'CSS', 'React', 'Python'].map((text, i) => ({ text, page: 1, x: 36, y: 60 + i * 12, w: 40, size: i ? 11 : 14 }));
  const right = ['Priya Nair', 'Pune | +91 98765 43210 | priya@example.com', 'Education', 'B.Com, Example College, 2025'].map((text, i) => ({ text, page: 1, x: 216, y: 60 + i * 20, w: 200, size: i ? 11 : 20 }));
  const all = [...rows, ...right];
  const { profile } = checkResume(r(all.map((x) => x.text).join('\n'), { rows: all }));
  assert.deepEqual([profile.name, profile.city], ['Priya Nair', 'Pune']);
});
