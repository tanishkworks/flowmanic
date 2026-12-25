import { citiesIn } from '../jobs/places';
import { skillsIn } from './skills';
import type { Profile, ResumeText, Row, Section, SectionKind } from './types';

const HEADINGS: [SectionKind, RegExp][] = [
  ['education', /^(?:my )?(?:education(?:al)?|academics?|scholastic|qualifications?)(?: (?:and|&) (?:training|certifications?|qualifications?|academics?))?(?: (?:details?|background|qualifications?|history|profile|credentials|record|summary))?$/],
  ['skills', /^(?:my )?(?:(?:technical|key|core|professional|soft|it|computer|relevant|additional|software|hard|top|areas? of|other|primary) )*(?:skills?|competenc(?:y|ies)|expertise|proficienc(?:y|ies)|technologies|tech stack|skill ?set)(?: (?:set|summary|and|&|tools?|abilities|interests|expertise|technologies|languages|highlights|certifications?))*$/],
  ['experience', /^(?:my )?(?:(?:work|professional|relevant|internship|industry|industrial|job|career|corporate|practical|teaching|training) )*(?:experiences?|internships?|employment|employment history|work history|career history)(?: (?:history|details?|summary|and|&|internships?|training|projects?))*$/],
  ['projects', /^(?:my )?(?:(?:academic|personal|key|major|minor|relevant|college|notable|selected|technical|final year|mini) )*projects?(?: (?:work|undertaken|details?|experience|and|&|internships?|done|completed|handled))*$/],
  ['summary', /^(?:(?:professional|career|executive|personal|resume|profile|job) )*(?:summary|objectives?|profile|about(?: me)?|introduction|overview|aim)(?: statement)?$/],
  ['certifications', /^(?:(?:professional|online|relevant|key|academic) )*(?:certifications?|certificates?|courses?|coursework|training|trainings|licen[sc]es?|workshops?)(?: (?:and|&) (?:\w+ ?){1,3}| (?:attended|completed|details?|courses?))*$/],
  ['achievements', /^(?:(?:key|academic|other|personal|notable) )*(?:achievements?|accomplishments?|awards?|hono(?:u)?rs?|recognitions?)(?: (?:and|&) (?:\w+ ?){1,3})?$/],
  ['activities', /^(?:(?:extra|co|other|leadership|volunteer(?:ing)?|positions?|roles?)[ -]?)*(?:curricular(?: activities)?|activities|leadership|volunteer(?:ing)?|responsibilit(?:y|ies)|of responsibility|involvement|curriculars?)(?: (?:and|&|experience|work|activities|achievements|\w+ responsibility))*$/],
  ['languages', /^(?:(?:known|spoken) )?languages?(?: (?:known|spoken|proficiency))?$/],
  ['interests', /^(?:(?:personal|my) )?(?:interests?|hobbies|areas? of interest)(?: (?:and|&) (?:interests?|hobbies))?$/],
  ['personal', /^(?:personal|contact)(?: (?:details?|information|info|profile|data|me))?$|^bio-?data$/],
  ['declaration', /^declaration$/],
  ['references', /^references?$/],
];

/** "E D U C A T I O N" back to "EDUCATION" */
export const isSpaced = (s: string) => /(?:^|\s{2,})(?:\p{L} ){3,}\p{L}(?:\s|$)/u.test(s);
const unspace = (s: string) => (isSpaced(s) ? s.split(/\s{2,}/).map((w) => (/^(?:\S )+\S$/.test(w) ? w.replace(/ /g, '') : w)).join(' ') : s);

export function headingKind(line: string): SectionKind | null {
  const s = unspace(line).replace(/[:\-–—_|•*#.]+\s*$/, '').replace(/^[^\p{L}]+/u, '').replace(/\s*\/\s*/g, ' and ').replace(/,\s*/g, ' and ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!s || s.length > 48) return null;
  for (const [kind, re] of HEADINGS) if (re.test(s)) return kind;
  return null;
}
/** "Skills: Java, SQL" on one line */
const inlineHeading = (line: string): SectionKind | null => {
  const m = /^([\p{L}&/ ]{4,30})\s*:\s*\S/u.exec(line);
  const k = m && headingKind(m[1]);
  return k === 'skills' || k === 'languages' || k === 'certifications' || k === 'interests' || k === 'education' ? k : null;
};

export function rowsOf(r: ResumeText): Row[] {
  return r.rows ?? (r.lines ?? r.text.split('\n')).map((text) => ({ text: text.trim() })).filter((x) => x.text);
}

/** Lines set like the headings we know, but with words we do not: "My journey", "Where I have been". */
export function oddHeadings(rows: Row[]): number[] {
  const known = rows.filter((r) => r.size && headingKind(r.text));
  if (known.length < 2) return [];
  const body = rows.filter((r) => r.size && r.text.length > 25).map((r) => r.size!).sort((a, b) => a - b);
  const usual = body[Math.floor(body.length / 2)] ?? 0;
  const sizes = known.map((r) => Math.round(r.size! * 2));
  const used = new Set(sizes.filter((x) => x / 2 >= usual + 0.75 && sizes.filter((y) => y === x).length >= 2));
  return rows.flatMap((r, i) => (i > 1 && r.size && used.has(Math.round(r.size * 2)) && !headingKind(r.text) && /^\p{L}[\p{L} &'’/-]{3,35}$/u.test(r.text) ? [i] : []));
}

export function findSections(rows: Row[]): Section[] {
  const out: Section[] = [];
  const odd = new Set(oddHeadings(rows));
  rows.forEach((row, i) => {
    if (odd.has(i)) {
      const last = out.at(-1);
      if (last && last.to > i) last.to = i;
      return;
    }
    const full = headingKind(row.text);
    // Inside a skills list, "Languages: Java, C" is a label and not a new section
    const inline = full ? null : inlineHeading(row.text);
    const kind = full ?? (inline && !(out.at(-1)?.kind === 'skills' && inline !== 'education') ? inline : null);
    if (!kind) return;
    // "Languages" or "Tools" alone in a skills block still belongs to it, but a new heading ends the last section
    const last = out.at(-1);
    if (last) last.to = Math.min(last.to, i);
    out.push({ kind, title: row.text.replace(/\s+/g, ' ').slice(0, 60), from: i, to: rows.length });
  });
  return out;
}

export const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/i;
export const PHONE = /(?:\+?91[\s-]?)?\(?\b[6-9]\d{4}\)?[\s-]?\d{5}\b|(?:\+?91[\s-]?)?\b[6-9]\d{2}[\s-]\d{3}[\s-]\d{4}\b|\+\d[\d\s-]{8,14}\d/;
export const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const POINT = `(?:${MONTH}[ ,.'’-]*(?:\\d{4}|\\d{2})|\\d{1,2}[/.-](?:19|20)\\d{2}|(?:19|20)\\d{2})`;
const DATES = new RegExp(`\\(?\\b${POINT}\\s*(?:-|–|—|to|till|until)\\s*(?:${POINT}|present|current(?:ly)?|now|ongoing|till date|date|(?:\\d{2})\\b)\\)?|\\b${MONTH}[ ,.'’-]*\\d{4} {1,4}${MONTH}[ ,.'’-]*\\d{4}\\b|\\b${MONTH}[ ,.'’-]*\\d{4}\\b|\\b\\d{1,2}[/-](?:19|20)\\d{2}\\b`, 'i');
const YEAR = /\b(?:19|20)\d{2}\b(?:\s*(?:-|–|—|to)\s*(?:(?:19|20)?\d{2}\b|present|current|ongoing))?/i;
const MARKS = /\b(?:c\.?g\.?p\.?a|s\.?g\.?p\.?a|g\.?p\.?a|percentage|marks|score)\b[^\d\n]{0,12}\d{1,2}(?:\.\d+)?(?:\s*(?:\/|out of)\s*\d+)?\s*%?|\b\d{2}(?:\.\d+)?\s*%|\b\d(?:\.\d+)?\s*\/\s*10\b|\b\d(?:\.\d+)?\s*(?:cgpa|gpa|sgpa)\b/i;
export const DEGREE =
  /\b(?:b\.?\s?tech|b\.\s?e\b|be(?=\s*(?:\(|in\b|,|-|–))|bachelor|master|b\.?\s?sc|b\.?\s?com|b\.?\s?b\.?\s?a|b\.?\s?c\.?\s?a|b\.?\s?a\b|b\.\s?s\.|m\.\s?s\.|b\.?\s?arch|b\.?\s?pharm|b\.?\s?ed|m\.?\s?tech|m\.\s?e\b|m\.?\s?sc|m\.?\s?com|m\.?\s?b\.?\s?a|m\.?\s?c\.?\s?a|m\.?\s?a\b|pgdm|ll\.?b|mbbs|ph\.?\s?d|diploma|iti|polytechnic|intermediate|higher secondary|senior secondary|secondary|hsc|ssc|sslc|puc|10\+2|class (?:x|10|12)|(?:10|12)(?:th)|x(?:ii)?(?:th)?\b|cbse|icse|isc|chartered accountant|ca (?:inter|final|foundation)|graduat(?:e|ion))/i;

export const BULLET = /^\s*(?:[•●▪■◦‣∙·*➢➤✓✔❖►▸○◆⁃–-]|o(?=\s))\s*/;
const JOBISH = /\b(?:developer|engineer|analyst|manager|designer|intern|executive|student|accountant|consultant|associate|specialist|marketer|writer|teacher|fresher|resume|curriculum|vitae|cv|profile|university|college|institute|school|road|street|nagar|india)\b/i;

export const datesIn = (s: string) => DATES.exec(s)?.[0].replace(/^\(|\)$/g, '').trim() ?? null;

function findName(rows: Row[], firstHeading: number): { text: string; i: number } | null {
  // With a side column the name can come after it, but it is still the largest line of the first page
  const sizes = rows.filter((r) => r.size && r.text.length > 2).map((r) => r.size!);
  const big = Math.max(0, ...sizes);
  const usual = sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)] ?? 0;
  const early = Math.min(12, Math.max(firstHeading, 4));
  const picks = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => i < early || (r.size && r.size === big && big > usual * 1.35 && (r.page ?? 1) === 1))
    .map(({ r, i }) => {
      // Name and phone often share a line, so only its first part counts
      const text = unspace(r.text).split(/\s{3,}|\s[|•·,]\s|\s*\|\s*|,/)[0].replace(/^(?:name\s*[:\-]\s*)/i, '').trim();
      return { text, i, size: r.size ?? 0 };
    })
    .filter(({ text }) => /^[\p{L}.'’ -]{3,40}$/u.test(text) && text.split(/\s+/).length <= 5 && /^\p{Lu}/u.test(text) && !JOBISH.test(text) && !DEGREE.test(text) && !headingKind(text) && !citiesIn(text).size && !skillsIn(text).length);
  if (!picks.length) return null;
  return picks.sort((a, b) => b.size - a.size || a.i - b.i)[0];
}

/** Titles of jobs or projects: lines with a date, or short lines followed by bullet points. */
function entries(rows: Row[], sections: Section[], kind: SectionKind): { title: string; dates: string | null }[] {
  const out: { title: string; dates: string | null; at: number }[] = [];
  for (const s of sections.filter((x) => x.kind === kind)) {
    for (let i = s.from + 1; i < s.to; i += 1) {
      const t = rows[i].text;
      if (BULLET.test(t)) continue;
      const dates = datesIn(t);
      const next = rows[i + 1]?.text ?? '';
      const short = t.split(/\s+/).length <= 14 && !/[.,;]$/.test(t) && /^[\p{Lu}\d]/u.test(t);
      if (!dates && !(short && i + 1 < s.to && BULLET.test(next))) continue;
      let title = t.replace(dates ?? '\u0000', '').replace(/\(\s*\)/g, '').replace(/\s{3,}/g, '  ').replace(/[\s|,()–—-]+$/, '').trim();
      const prev = out.at(-1);
      // A line that is only a date belongs to the line above or below it
      if (title.length < 3) {
        if (prev && !prev.dates && i - prev.at <= 2) { prev.dates = dates; continue; }
        const near = [rows[i - 1], rows[i + 1]].find((r) => r && r !== rows[s.from] && !BULLET.test(r.text) && !datesIn(r.text));
        if (!near) continue;
        title = near.text;
      }
      // Company on one line and job title on the next
      if (prev && i - prev.at === 1) {
        if (!prev.title.includes(title)) prev.title = `${prev.title}, ${title}`;
        prev.dates ??= dates;
        prev.at = i;
        continue;
      }
      out.push({ title, dates, at: i });
    }
  }
  return out.slice(0, 8).map(({ title, dates }) => ({ title: title.length > 90 ? `${title.slice(0, 89)}…` : title, dates }));
}

export function readProfile(r: ResumeText): Profile {
  const rows = rowsOf(r);
  const text = `${r.text}\n${rows.map((x) => x.text).join('\n')}`;
  const sections = findSections(rows);
  const first = sections.find((s) => s.from > 0)?.from ?? Math.min(rows.length, 8);
  const head = rows.slice(0, Math.max(first, 6)).map((x) => x.text).join('\n');
  const personal = [
    ...sections.filter((s) => s.kind === 'personal').flatMap((s) => rows.slice(s.from, s.to)),
    ...rows.filter((x) => /\b(?:address|location|city)\s*[:\-–]/i.test(x.text)),
  ].map((x) => x.text).join('\n');
  const name = findName(rows, first);
  // With a side column the lines under the name come after that column
  const nextHeading = name ? sections.find((s) => s.from > name.i)?.from ?? rows.length : 0;
  const underName = name ? rows.slice(name.i, Math.min(name.i + 4, nextHeading)).map((x) => x.text).join('\n') : '';
  const city = [...citiesIn(head), ...citiesIn(underName), ...citiesIn(personal)][0] ?? null;
  const links = [...new Set([...text.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|github\.com|behance\.net|leetcode\.com|kaggle\.com|medium\.com|[\w-]+\.github\.io|[\w-]+\.vercel\.app|[\w-]+\.netlify\.app)(?:\/[\w.%/-]*)?/gi)].map((m) => m[0].replace(/^https?:\/\/(?:www\.)?|[/.]+$/g, '')))];
  const education: Profile['education'] = [];
  for (const s of sections.filter((x) => x.kind === 'education')) {
    for (let i = s.from; i < s.to; i += 1) {
      const t = rows[i].text;
      if (i === s.from && headingKind(t)) continue;
      const near = rows.slice(i, Math.min(i + 3, s.to)).map((x) => x.text);
      if (!DEGREE.test(t)) continue;
      const stop = near.findIndex((x, k) => k > 0 && DEGREE.test(x));
      const block = near.slice(0, stop < 0 ? near.length : stop).join('\n');
      const title = t.split(/\s{3,}/)[0].replace(BULLET, '').replace(YEAR, '').replace(MARKS, '').replace(/\(\s*\)/g, '').replace(/[\s|,:;(–—-]+$/, '').trim();
      if (title.length > 2) education.push({ title: title.length > 90 ? `${title.slice(0, 89)}…` : title, year: YEAR.exec(block)?.[0] ?? null, marks: MARKS.exec(block)?.[0].trim() ?? null });
    }
  }
  return {
    name: name?.text ?? null,
    email: EMAIL.exec(text)?.[0] ?? null,
    phone: PHONE.exec(text)?.[0].trim() ?? null,
    city: city && city.replace(/\b\p{L}/gu, (c) => c.toUpperCase()),
    links,
    sections,
    education: education.slice(0, 6),
    experience: entries(rows, sections, 'experience'),
    projects: entries(rows, sections, 'projects'),
    skills: skillsIn(text).map((s) => s[0]),
  };
}
