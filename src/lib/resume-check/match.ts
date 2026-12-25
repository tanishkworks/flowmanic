import { parseYears } from '../jobs/years';
import { BULLET, DEGREE, readProfile, rowsOf } from './profile';
import { countSkill, hasSkill, skillsIn } from './skills';
import type { ResumeText } from './types';

export interface SkillMatch {
  name: string;
  /** The post says it is only nice to have */
  extra: boolean;
  /** Times the post names it */
  asked: number;
  /** used: in a job, project or summary. listed: only in the skills list. */
  where: 'used' | 'listed' | null;
}

export interface JobMatch {
  /** General abilities the post names. They are not counted, because writing the word proves nothing. */
  general: string[];
  /** 0 to 100, from the skills alone. Nice-to-have skills count half. null when the post names none we know. */
  percent: number | null;
  skills: SkillMatch[];
  title: { text: string; found: boolean } | null;
  /** Least years of experience the post asks for */
  years: number | null;
  degree: { asked: string; found: boolean } | null;
  /** Names in the post that we do not know and that are not in the resume */
  others: string[];
}

const EXTRA_HEAD = /^\W*(?:(?:preferred|desired|desirable|bonus|optional|additional)\b.{0,40}|(?:nice|good) to have.{0,20}|(?:brownie|plus) points.{0,20})\W*$/i;
const NEW_HEAD = /^\W*(?:requirements?|must.have|responsibilit|what you|who you|about|qualifications?|required|skills|benefits|perks|role|job description|key )/i;
const EXTRA_LINE = /\b(?:is|are|would be|will be) (?:a |an )?(?:added |big |definite )?(?:plus|bonus|advantage)\b|\b(?:a|added) plus\b|\b(?:nice|good) to have\b|\bpreferred\b/i;
const ROLE = /\b(?:developer|engineer|analyst|manager|designer|intern(?:ship)?|executive|accountant|consultant|associate|specialist|writer|teacher|tester|trainee|officer|assistant|recruiter|architect|administrator|representative|scientist|coordinator|marketer|editor|programmer|supervisor|technician|lead)\b/i;
const GENERAL = new Set(['Communication Skills', 'Problem Solving', 'Teamwork', 'Leadership', 'Time Management', 'Interpersonal Skills', 'Analytical Skills', 'Coordination', 'Documentation', 'Operations', 'Presentation Skills', 'Stakeholder Management', 'Process Improvement', 'English']);
const NOT_TITLE = /[.!?]$|\b(?:we|you|our|your|is|are|will|looking|hiring for|team)\b/i;

const DEGREES: [string, RegExp, RegExp][] = [
  ['an engineering degree', /\bb\.\s?e\b|\bbe\s*\/|\/\s*be\b|\bb\.?\s?tech\b|\bengineering (?:degree|graduate)|bachelor'?s?(?: degree)? in (?:\w+ )?engineering/i, /\bb\.\s?e\b|\bbe (?:in|\()|\bb\.?\s?tech\b|\bm\.?\s?tech\b|bachelor of (?:engineering|technology)/i],
  ['an MBA or PGDM', /\b(?:mba|pgdm)\b/i, /\b(?:m\.?\s?b\.?\s?a|pgdm)\b|master of business/i],
  ['a commerce degree', /\bb\.?\s?com\b|\bcommerce (?:degree|graduate|background)/i, /\b[bm]\.?\s?com\b|(?:bachelor|master)s? (?:of|in) commerce|\bb\.?\s?b\.?\s?a\b/i],
  ['CA or CA Inter', /\b(?:ca inter(?:mediate)?|semi.?qualified ca|chartered accountant|qualified ca)\b/i, /\bca\b|chartered accountant/i],
  ['a degree', /\b(?:any (?:graduate|degree)|graduat(?:e|ion)|bachelor'?s?|degree)\b/i, /\bb\.\s?e\b|\b(?:b\.?\s?(?:tech|sc|com|b\.?a|c\.?a|a|arch|pharm|ed)\b|bachelor|graduat|m\.?\s?(?:b\.?a|c\.?a|tech|sc|com|a)\b|master)/i],
];

/** Capital-letter names we ignore because they are not skills */
const NOISE = new Set(`HR CTC LPA WFH WFO IST EOD USA US UK UAE EU EMEA APAC ID AM PM FAQ CEO CTO CFO COO VP INR USD GMV ROI KPI KPIS OKR OKRS TAT SLA SLAS PF ESI PTO LGBTQ EEO JD CV NCR BLR IT B2B B2C MNC SME SMES MSME PAN YOE BE BTECH MBA BCA MCA BBA BCOM MCOM BSC MSC CA CS PHD PGDM II III IV LLC LTD PVT INC AND OR NOT THE FOR ASAP TBD FY FTE P&L UG PG Q1 Q2 Q3 Q4 LinkedIn YouTube WhatsApp GitHub Naukri OK TV PC NA AI NYSE NASDAQ`.split(' '));

const ROLE_HEAD = /^\W*(?:(?:key |main |your |core |primary )?(?:requirements?|responsibilit\w+|qualifications?|skills?|duties|must.haves?|eligibility)\b.{0,40}|(?:about|the) (?:the )?(?:role|job|position)\b.{0,30}|what (?:you|we).{0,45}|who you.{0,30}|job (?:description|summary)|you (?:will|have|should|are)\b.{0,30}|(?:desired|preferred|required|nice|good|technical|minimum|basic)\b.{0,40})\W*$/i;
const COMPANY_HEAD = /^\W*(?:about (?!the (?:role|job|position)|you\b).{2,40}|who we are|our (?:company|story|culture|values|mission).{0,20}|why (?:join|work|us|you).{0,40}|(?:perks|benefits)\b.{0,30}|what we offer.{0,20}|equal (?:employment )?opportunity.{0,30})\W*$/i;

/** Leaves out what a company says about itself, so its own products are not taken for skills the job needs. */
export function jobPart(post: string): string {
  const lines = post.split(/\r?\n/);
  if (!lines.some((l) => ROLE_HEAD.test(l) && l.trim().length < 70)) return post;
  let keep = false;
  const out: string[] = lines.slice(0, 1);
  for (const l of lines.slice(1)) {
    if (COMPANY_HEAD.test(l)) keep = false;
    else if (l.trim().length < 70 && ROLE_HEAD.test(l)) keep = true;
    if (keep && !/equal (?:employment )?opportunity|discriminat|recruit(?:ment|ing|er)s? (?:process|fraud|scam|agenc|will|does|do)\b|fake (?:job|offer)/i.test(l)) out.push(l);
  }
  return out.join('\n');
}

export function matchJob(resume: ResumeText, whole: string): JobMatch {
  const post = jobPart(whole);
  const rows = rowsOf(resume);
  const profile = readProfile(resume);
  const all = `${resume.text}\n${rows.map((r) => r.text).join('\n')}`;
  const listRows = new Set(profile.sections.filter((s) => s.kind === 'skills').flatMap((s) => Array.from({ length: s.to - s.from }, (_, i) => s.from + i)));
  const used = rows.filter((_, i) => !listRows.has(i)).map((r) => r.text).join('\n');

  let extraPart = false;
  const must: string[] = [];
  const nice: string[] = [];
  for (const line of post.split(/\r?\n/)) {
    const t = line.trim();
    if (EXTRA_HEAD.test(t)) extraPart = true;
    else if (extraPart && !BULLET.test(line) && t.length < 60 && (NEW_HEAD.test(t) || /:$/.test(t))) extraPart = false;
    // Long posts pasted as one block are split into sentences, so "X is a plus" does not cover the whole post
    for (const part of t.replace(/([.;])\s+(?=[A-Z])/g, '$1\n').split('\n')) (extraPart || EXTRA_LINE.test(part) ? nice : must).push(part);
  }
  const mustText = must.join('\n');

  const named = skillsIn(post);
  const skills = named
    .filter((names) => !GENERAL.has(names[0]))
    .map((names): SkillMatch => ({
      name: names[0], extra: !hasSkill(mustText, names), asked: countSkill(post, names),
      where: hasSkill(used, names) ? 'used' : hasSkill(all, names) ? 'listed' : null,
    }))
    .sort((a, b) => Number(a.extra) - Number(b.extra) || b.asked - a.asked);
  const weight = (s: SkillMatch) => (s.extra ? 0.5 : 1);
  const total = skills.reduce((a, s) => a + weight(s), 0);

  const known = all.toLowerCase();
  const names = new Map<string, number>();
  for (const m of post.matchAll(/(?:^|[^\p{L}\d&.])([A-Z][A-Z\d&+#]{1,9}|[A-Z][a-z]+[A-Z][A-Za-z\d]+)(?![\p{L}\d])/gu)) {
    const w = m[1];
    if (NOISE.has(w) || NOISE.has(w.toUpperCase()) || skillsIn(w).length || known.includes(w.toLowerCase())) continue;
    // A post with whole lines in capitals is shouting, not naming tools
    const line = post.slice(post.lastIndexOf('\n', m.index + m[0].length - 1) + 1).split('\n')[0];
    if (line.length > 6 && line === line.toUpperCase()) continue;
    if (skills.some((s) => s.name.toLowerCase().includes(w.toLowerCase()))) continue;
    names.set(w, (names.get(w) ?? 0) + 1);
  }

  const degree = DEGREES.find(([, asked]) => asked.test(whole));
  return {
    percent: total ? Math.round((skills.reduce((a, s) => a + (s.where ? weight(s) : 0), 0) / total) * 100) : null,
    skills,
    general: named.map((n) => n[0]).filter((n) => GENERAL.has(n)),
    title: findTitle(whole, known),
    years: parseYears('', whole).min || null,
    degree: degree ? { asked: degree[0], found: degree[2].test(all) || (degree[0] === 'a degree' && DEGREE.test(all) && /\b(?:b|m)\.?\s?\w+/i.test(all) && profile.education.some((e) => /\b[bm]\.?\s?(?:e|a|tech|sc|com|ba|ca)\b/i.test(e.title))) } : null,
    others: [...names].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n),
  };
}

/** The job title: a line that says so, or a short first line that reads like one. */
function findTitle(post: string, resume: string): JobMatch['title'] {
  const lines = post.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const said = lines.map((l) => /^(?:job (?:title|role)|role|position|designation|title|hiring(?: for)?|we(?:'|’)?re hiring)\s*[:\-–]\s*(.{3,60})$/i.exec(l)?.[1]).find((l) => l && ROLE.test(l));
  const first = lines.slice(0, 3).find((l) => l.length <= 70 && ROLE.test(l) && !NOT_TITLE.test(l));
  const raw = said ?? first;
  if (!raw) return null;
  const text = raw.replace(/\s*[([|].*$|\s+at\s+.*$/i, '').replace(/\s+[-–—]\s+(?=.*(?:fresher|india|remote|hybrid|on.?site|full.?time|part.?time|immediate|\d)|\p{L}+$).*$/iu, '').replace(/[,:]\s*$/, '').trim();
  if (text.length < 4) return null;
  const words = text.toLowerCase().match(/[a-z+#.]{2,}/g)?.filter((w) => !/^(?:senior|junior|jr|sr|trainee|intern|associate|fresher|and|of|the)\.?$/.test(w)) ?? [];
  // "Java Developer" must stand together, not as two words on different pages
  const together = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]+(?:\\w+[\\s-]+)?'));
  return { text, found: words.length > 0 && together.test(resume) };
}
