import assert from 'node:assert/strict';
import test from 'node:test';
import { checkResume, columnLines, matchJobPost, splitRowShare, type ResumeText } from '../src/lib/resume-check';

const good = `Asha Rao\nasha@example.com | +91 98765 43210\nEducation\nB.Tech, 2026\nSkills\nJava, SQL\nProjects\n` +
  Array.from({ length: 5 }, (_, i) => `• Built module ${i} that handled ${i + 2} user requests a second in the college project`).join('\n');
const r = (text: string, extra: Partial<ResumeText> = {}): ResumeText => ({ kind: 'pdf', text, pages: 1, splitRows: 0, ...extra });
const ids = (x: ResumeText) => checkResume(x).filter((f) => f.level !== 'ok').map((f) => f.id);

test('a clean resume has nothing to fix', () => assert.deepEqual(ids(r(good)), []));
test('a picture-only file is reported alone', () => assert.deepEqual(ids(r('')), ['no-text']));
test('missing phone is reported', () => assert.ok(ids(r(good.replace('+91 98765 43210', ''))).includes('contact')));
test('phone formats used in India are recognised', () => {
  for (const p of ['9876543210', '+91-9876543210', '98765 43210', '+91 987 654 3210'])
    assert.ok(!ids(r(good.replace('+91 98765 43210', p))).includes('contact'), p);
});
test('a year range is not a phone number', () => assert.ok(ids(r(good.replace('+91 98765 43210', '2022 - 2026'))).includes('contact')));
test('weak openings, icons and length are reported', () => {
  const f = ids(r(`${good}\n• Worked on the website\n\uE0B0 mail`, { pages: 4 }));
  for (const id of ['weak', 'icons', 'length']) assert.ok(f.includes(id), id);
});
test('job post matching respects similar names', () => {
  const m = matchJobPost('JavaScript, C++, ReactJS, MS Excel', 'Need Java, C++, React.js, Excel and SQL. JavaScript a plus.');
  assert.deepEqual(m.found.sort(), ['C++', 'Excel', 'JavaScript', 'React']);
  assert.deepEqual(m.missing.sort(), ['Java', 'SQL']);
});
test('dates on the right are not a second column', () => {
  const items = Array.from({ length: 20 }, (_, i) => [
    { str: 'Company name here', x: 40, y: i * 14, width: 120 },
    { str: 'Jan 2026', x: 500, y: i * 14, width: 50 },
  ]).flat();
  assert.ok(splitRowShare(items, 595) < 0.3);
});
test('two columns that do not share baselines are found', () => {
  const items = Array.from({ length: 18 }, (_, i) => [
    { str: 'Selenium', x: 30, y: i * 14, width: 60 },
    { str: 'Built an attendance app for the lab', x: 200, y: i * 15 + 5, width: 300 },
  ]).flat();
  assert.ok(splitRowShare(items, 595) >= 0.5);
});
test('a normal one-column page is not flagged', () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ str: 'x', x: 40, y: i * 14, width: i % 5 ? 420 : 70 }));
  assert.equal(splitRowShare(items, 595), 0);
});

test('a left column does not hide weak wording or headings on the right', () => {
  const at = (str: string, x: number, y: number) => ({ str, x, y, width: str.length * 5 });
  const items = [
    at('SKILLS', 40, 700), at('EXPERIENCE', 230, 700),
    at('Java', 40, 685), at('Worked on backend APIs', 230, 685),
    at('SQL', 40, 670), at('\u2022', 230, 670), at('Helped the team', 262, 670), at('test', 340, 670),
    at('Python', 40, 655), at('EDUCATION', 230, 655),
  ];
  const lines = columnLines(items);
  assert.deepEqual(lines, ['SKILLS', 'EXPERIENCE', 'Java', 'Worked on backend APIs', 'SQL', '\u2022 Helped the team test', 'Python', 'EDUCATION']);
  const text = `asha@mail.in 9876543210 SKILLS EXPERIENCE\nJava Worked on backend APIs\nSQL Helped the team test\nPython EDUCATION\n${'word '.repeat(40)}`;
  const found = checkResume({ kind: 'pdf', text, pages: 1, splitRows: 0.8, lines });
  assert.match(found.find((f) => f.id === 'weak')?.title ?? '', /^2 lines/);
  assert.equal(found.find((f) => f.id === 'headings')?.level, 'ok');
});
