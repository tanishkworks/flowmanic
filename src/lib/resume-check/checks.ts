import { BULLET, EMAIL, MONTH, PHONE, datesIn, headingKind, isSpaced, oddHeadings, readProfile, rowsOf } from './profile';
import type { Finding, Group, Level, Profile, Report, ResumeText, Row, Section } from './types';

/** Icon fonts and broken letters show up in these ranges. */
const BROKEN = /[\uE000-\uF8FF\uFFFD]/g;
const WEAK = /^(?:worked (?:on|with|as|in)|working (?:on|with|as|in)|helped|helping|assisted|assisting|responsible for|responsibilities included|involved in|participated in|part of|was part of|handled|did|made use of|contributed to|exposure to|tasked with|duties included|learn(?:ed|t) about|gained (?:knowledge|experience|exposure))\b/i;
const CLICHE = /\b(?:hard[- ]?working|team player|go[- ]getter|self[- ]motivated|highly motivated|quick learner|fast learner|detail[- ]oriented|results?[- ]oriented|think outside the box|out of the box|dynamic (?:individual|professional|person)|passionate individual|punctual|sincere|honest)\b/gi;
const OBJECTIVE = /\b(?:(?:seeking|looking for|to (?:obtain|secure|get|work in|seek)|want to work)\b.{0,60}\b(?:challenging|reputed|esteemed|growth|organi[sz]ation|position|environment)|utili[sz]e my skills|enhance my (?:skills|knowledge)|grow (?:along )?with the (?:organi[sz]ation|company))\b/i;
const PRIVATE: [string, RegExp][] = [
  ['date of birth', /\b(?:date of birth|d\.?o\.?b\.?|birth ?date)\b\s*[:\-–]?/i],
  ["parent's name", /\b(?:father|mother|husband|guardian)(?:['’]?s)?\s*(?:name|occupation)\b|\b[sd]\/o\b/i],
  ['marital status', /\bmarital status\b|\b(?:unmarried)\b/i],
  ['religion or caste', /\b(?:religion|caste)\s*[:\-–]/i],
  ['gender', /\b(?:gender|sex)\s*[:\-–]/i],
];
const ID_NUMBER = /\b(?:aadha?ar|pan(?: card)?|passport)\b[^\n]{0,14}(?:\d{4}\s?\d{4}\s?\d{4}|[A-Z]{5}\d{4}[A-Z]|[A-Z]\d{7})\b/i;
/** Mistake, then the right spelling. Only words that are never right. */
const SPELLING = Object.fromEntries(
  `recieved:received recieve:receive acheived:achieved acheive:achieve acheivement:achievement acheivements:achievements achievment:achievement achievments:achievements experiance:experience experince:experience expirience:experience knowlege:knowledge knowladge:knowledge knowlegde:knowledge langauge:language langauges:languages lanaguage:language proffesional:professional professinal:professional profesional:professional responsibilty:responsibility responsiblity:responsibility responsibilites:responsibilities responsibilties:responsibilities managment:management mangement:management developement:development devlopment:development devloped:developed developped:developed enviroment:environment enviornment:environment communcation:communication comunication:communication commmunication:communication succesful:successful successfull:successful succesfully:successfully sucessfully:successfully collage:college univercity:university univeristy:university certifcate:certificate certficate:certificate certifcation:certification seperate:separate definately:definitely occured:occurred untill:until begining:beginning buisness:business bussiness:business orgnization:organization organsation:organisation organistion:organisation implimented:implemented implemention:implementation maintainance:maintenance maintanance:maintenance maintenence:maintenance maintaned:maintained perfomance:performance performence:performance analysed:analysed anaylsis:analysis analyis:analysis anlysis:analysis databse:database datbase:database algoritm:algorithm algorithim:algorithm algorithims:algorithms statergy:strategy stratergy:strategy stratergies:strategies intership:internship internsip:internship libary:library libaries:libraries technolgy:technology tecnology:technology techonology:technology techincal:technical tehnical:technical sofware:software softwere:software programing:programming progamming:programming requirment:requirement requirments:requirements refrence:reference refrences:references curiculum:curriculum extracuricular:extracurricular colaborated:collaborated collabrated:collaborated colaboration:collaboration co-ordinated:coordinated effeciency:efficiency efficency:efficiency effecient:efficient intrested:interested intrests:interests intrest:interest hobbys:hobbies particpated:participated partcipated:participated writting:writing writen:written leadersip:leadership strenghts:strengths strenghs:strengths strenghth:strength acadmic:academic acedemic:academic acadamic:academic eductaion:education educaton:education objctive:objective oppurtunity:opportunity oppurtunities:opportunities oppertunity:opportunity challanging:challenging challange:challenge adress:address reponsible:responsible responsable:responsible excercise:exercise garduated:graduated graudate:graduate gradute:graduate custmer:customer costumer:customer`
    .split(/\s+/).map((p) => p.split(':')).filter(([a, b]) => a !== b),
);
/** "collage" and "costumer" are real words, so they count only where the other one is clearly meant */
const CONTEXT: Record<string, RegExp> = { collage: /\b(?:engineering|degree|arts|govt|government|my|from|b\.?tech|\w+['’]s) collage\b|\bcollage of\b/i, costumer: /\bcostumer (?:service|support|care|satisfaction|quer|relation)/i };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const short = (l: string) => (l.length > 140 ? `${l.slice(0, 139)}…` : l);
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

export interface Point {
  text: string;
  rows: number[];
}

const WORK = new Set(['experience', 'projects', 'achievements', 'activities', 'certifications']);

/** The bullet points, each with the lines it runs over. A line that wraps is part of the bullet above it. */
export function bulletPoints(rows: Row[], sections: Section[]): Point[] {
  const out: Point[] = [];
  let open: { point: Point; row: Row } | null = null;
  rows.forEach((row, i) => {
    if (BULLET.test(row.text)) {
      const text = row.text.replace(BULLET, '').trim();
      open = { point: { text, rows: [i] }, row };
      out.push(open.point);
      return;
    }
    if (!open) return;
    const { point, row: first } = open;
    if (!point.text) point.text = row.text;
    else {
      // Word keeps a whole paragraph together. In a PDF the rest of a bullet starts to the right of its mark.
      const placed = first.x !== undefined && row.x !== undefined;
      const last = rows[point.rows.at(-1)!];
      const goesOn = placed && row.page === first.page && row.x! > first.x! + 2 && Math.abs(row.y! - last.y!) < Math.max(20, (row.size ?? 10) * 2) && !headingKind(row.text) && !datesIn(row.text);
      if (!goesOn) {
        open = null;
        return;
      }
      point.text += ` ${row.text}`;
    }
    point.rows.push(i);
  });
  if (!out.length) out.push(...impliedPoints(rows, sections));
  // Skills and hobbies are often written as bullets too. Only bullets that describe work are judged.
  const sectionOf = (i: number) => sections.findLast((s) => s.from <= i && i < s.to)?.kind;
  return out.filter((p) => {
    // "• Google   Mountain View" is the name of a job, not a bullet point about it
    if (p.text.split(/\s+/).length < 3 || (/\s{3}/.test(p.text) && p.text.split(/\s+/).length < 9)) return false;
    const kind = sectionOf(p.rows[0]);
    return !kind || kind === 'experience' || kind === 'projects' || (WORK.has(kind) && WEAK.test(p.text));
  });
}

/** Resumes made in a browser often lose their bullet marks, so we go by sentences under each job or project. */
function impliedPoints(rows: Row[], sections: Section[]): Point[] {
  const out: Point[] = [];
  const odd = oddHeadings(rows).map((from) => ({ from, to: Math.min(rows.length, ...[...oddHeadings(rows), ...sections.map((x) => x.from)].filter((x) => x > from)) }));
  for (const s of [...sections.filter((x) => x.kind === 'experience' || x.kind === 'projects'), ...odd]) {
    const own = rows.slice(s.from + 1, s.to);
    // How far lines run in this column, on the whole resume. One section can hold only short lines.
    const starts = Math.min(...own.map((x) => x.x ?? 0));
    const ends = Math.max(0, ...own.map((x) => (x.x ?? 0) + (x.w ?? 0)));
    const edge = Math.max(ends, ...rows.filter((x) => (x.x ?? 0) >= starts - 4 && (x.x ?? 0) < ends).map((x) => (x.x ?? 0) + (x.w ?? 0)));
    /** Width of the first word and the space before it. */
    const word = (x: Row) => ((x.w ?? 0) / Math.max(1, x.text.length)) * (x.text.split(/\s/)[0].length + 1);
    let open: Point | null = null;
    own.forEach((row, k) => {
      const i = s.from + 1 + k;
      const prev = own[k - 1];
      // This line starts small, or its first word had no room on the line before: it is the same sentence. “Prepared ...” starts a new one
      if (open && prev && row.x !== undefined && prev.x === row.x && (/^\p{Ll}/u.test(row.text) || (!/^\p{Lu}\p{Ll}+ed\s/u.test(row.text) && prev.x! + (prev.w ?? 0) + word(row) > edge))) {
        open.text += ` ${row.text}`;
        open.rows.push(i);
        return;
      }
      open = null;
      const count = row.text.split(/\s+/).length;
      const inside = row.x === undefined || own.some((x) => x.x !== undefined && x.x < row.x! - 4);
      if (count < (row.x === undefined ? 7 : 4) || !inside || /\s{3}/.test(row.text) || (datesIn(row.text) && count < 12) || !/^\p{Lu}/u.test(row.text)) return;
      open = { text: row.text, rows: [i] };
      out.push(open);
    });
  }
  return out;
}

/** A real figure: 30, 12%, ₹2 lakh, 1,200+. Years and names such as HTML5, S3 or B2B do not count. */
export const hasFigure = (s: string) =>
  /(?:^|[^\p{L}\d.])[₹$]?\d[\d,.]*(?!\p{L}{2,}\d)|\b(?:two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|lakhs?|crores?)\b/iu.test(
    s.replace(new RegExp(`${MONTH}[ ,.'’-]*\\d{2,4}|\\b(?:19|20)\\d{2}\\b`, 'gi'), ' ').replace(/\b(?:python|java|html|css|es|ga|web|version|v|php|angular|class|std|semester|sem|phase|level|tier|part|windows|office|erp)\s?\d[\d.]*/gi, ' '),
  );

interface Make {
  id: string;
  group: Group;
  points: number;
  /** 0 to 1 */
  part: number;
  level: Level;
  title: string;
  detail: string;
  examples?: string[];
  rows?: number[];
}

export function checkResume(r: ResumeText): Report {
  const rows = rowsOf(r);
  const profile = readProfile(r);
  const seen = rows.map((x) => x.text).join('\n');
  const text = `${r.text}\n${seen}`;
  const words = r.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const f = r.file ?? {};

  if (words < 40) {
    return finish(profile, [
      {
        id: 'no-text', group: 'reading', points: 100, part: 0, level: 'fix',
        title: words === 0 ? 'There is no text in this file' : `There are only ${words} words in this file`,
        detail: 'Your resume is probably saved as a picture, which happens with scans and some design apps. Software that reads text will find almost nothing. Open the original and export it again as a PDF with selectable text.',
      },
    ]);
  }

  const out: Make[] = [];
  const add = (m: Make) => out.push(m);
  const where = (test: (t: string) => boolean) => rows.flatMap((x, i) => (test(x.text) ? [i] : []));

  /* ---------- Can software read it ---------- */
  const two = r.splitRows >= 0.5;
  add({
    id: 'columns', group: 'reading', points: 18, part: two ? 0 : 1, level: two ? 'fix' : 'ok',
    title: two ? 'It is laid out in two columns' : 'One column',
    detail: two
      ? 'Some software reads straight across the page and mixes the two sides into one sentence. Greenhouse, a hiring system many companies use, lists columns as a reason resumes fail to load. Move everything into one column.'
      : 'Lines are read from left to right, in the order you meant.',
  });

  if (f.tables !== undefined) {
    add({
      id: 'tables', group: 'reading', points: 5, part: f.tables ? 0 : 1, level: f.tables ? 'look' : 'ok',
      title: f.tables ? `${f.tables} ${plural(f.tables, 'table', 'tables')} in the Word file` : 'No tables',
      detail: f.tables ? 'Tables can come out in the wrong order or get skipped. Write the same information as plain lines, even your marks.' : 'Text in tables can get skipped. Yours has none.',
    });
  }

  if (f.headerText !== undefined || f.boxText !== undefined) {
    const aside = `${f.headerText ?? ''}\n${f.boxText ?? ''}`;
    const boxed = new Set((f.boxText ?? '').split('\n'));
    const plain = r.text.split('\n').filter((l) => !boxed.has(l)).join('\n');
    // Repeating them in the header is fine, as long as the page has them too
    const hidden = [EMAIL, PHONE].some((re) => re.test(aside) && !re.test(plain));
    const box = (f.boxText ?? '').trim().split(/\s+/).filter(Boolean).length;
    add({
      id: 'aside', group: 'reading', points: 7, part: hidden ? 0 : box > 5 ? 0.4 : 1, level: hidden ? 'fix' : box > 5 ? 'look' : 'ok',
      title: hidden ? 'Your contact details are in a Word header, footer or text box' : box > 5 ? 'Some of your text is inside text boxes' : 'Nothing hidden in headers or text boxes',
      detail: hidden || box > 5 ? 'Software often skips these places. Cut the text out and type it as normal lines on the page.' : 'Everything is in the main page, where software looks.',
    });
  }

  if (f.pictures !== undefined) {
    add({
      id: 'pictures', group: 'reading', points: 4, part: f.pictures ? 0 : 1, level: f.pictures ? 'look' : 'ok',
      title: f.pictures ? 'There is a photo or picture' : 'No pictures',
      detail: f.pictures ? 'Pictures have no words, so software reads nothing there, and some systems trip over them. Take out photos, logos and skill bars unless the company asked for a photo.' : 'Everything is written as words.',
    });
  }

  const broken = r.text.match(BROKEN)?.length ?? 0;
  add({
    id: 'icons', group: 'reading', points: 4, part: broken ? (broken > 6 ? 0 : 0.4) : 1, level: broken ? 'look' : 'ok',
    title: broken ? `${broken} ${plural(broken, 'symbol does', 'symbols do')} not come out as text` : 'No broken symbols',
    detail: broken ? 'These are usually icons for phone, email or skills. Replace each one with a word.' : 'Every letter and mark can be read.',
    rows: broken ? where((t) => new RegExp(BROKEN.source).test(t)) : undefined,
  });

  const spaced = where(isSpaced);
  add({
    id: 'spaced', group: 'reading', points: 4, part: spaced.length ? 0 : 1, level: spaced.length ? 'fix' : 'ok',
    title: spaced.length ? 'Some words have a space between every letter' : 'Words are written normally',
    detail: spaced.length ? 'Software reads “S K I L L S” as six separate letters, so it misses the heading. Type the word normally. You can still spread the letters with your editor’s character spacing setting.' : 'No spaced-out letters.',
    examples: spaced.slice(0, 2).map((i) => rows[i].text), rows: spaced,
  });

  const sized = rows.filter((x) => x.size && x.text.length > 25);
  if (sized.length > 5) {
    const mid = sized.map((x) => x.size!).sort((a, b) => a - b)[Math.floor(sized.length / 2)];
    const tiny = mid < 9;
    add({
      id: 'small', group: 'reading', points: 2, part: tiny ? 0 : 1, level: tiny ? 'look' : 'ok',
      title: tiny ? `Most of the text is only ${mid.toFixed(1)} points` : 'Text is a readable size',
      detail: tiny ? 'A person has to squint at this, most of all on a phone. Use 10 to 11 points and cut lines you do not need.' : `Most of it is about ${Math.round(mid)} points.`,
    });
  }

  if (f.bytes !== undefined) {
    const mb = f.bytes / 1024 / 1024;
    add({
      id: 'bytes', group: 'reading', points: 2, part: mb > 2.5 ? 0 : 1, level: mb > 2.5 ? 'look' : 'ok',
      title: mb > 2.5 ? `The file is ${mb.toFixed(1)} MB` : 'Small enough to upload anywhere',
      detail: mb > 2.5 ? 'Greenhouse does not read resumes over 2.5 MB. Large pictures are the usual cause.' : `${mb < 0.1 ? 'Under 0.1' : mb.toFixed(1)} MB.`,
    });
  }

  if (f.hiddenLetters && f.hiddenLetters > 30) {
    add({
      id: 'hidden', group: 'reading', points: 4, part: 0, level: 'look',
      title: 'There is text a person cannot see',
      detail: 'This happens when a scan is turned into text, or when keywords are hidden on purpose. Scanned text often has wrong letters, and recruiters reject hidden keywords. Export a fresh PDF from the original.',
    });
  }

  /* ---------- Can it find your details ---------- */
  const spot = (re: RegExp) => where((t) => re.test(t)).slice(0, 1);
  add({
    id: 'email', group: 'details', points: 7, part: profile.email ? 1 : 0, level: profile.email ? 'ok' : 'fix',
    title: profile.email ? 'Email address found' : 'No email address found',
    detail: profile.email ?? 'It may be missing, inside a picture, or in a Word header. Type it as normal text at the top of the page.',
    rows: profile.email ? undefined : [],
  });
  add({
    id: 'phone', group: 'details', points: 6, part: profile.phone ? 1 : 0, level: profile.phone ? 'ok' : 'fix',
    title: profile.phone ? 'Phone number found' : 'No phone number found',
    detail: profile.phone ?? 'We look for a 10-digit mobile number. Type it as normal text at the top of the page.',
  });
  add({
    id: 'name', group: 'details', points: 3, part: profile.name ? 1 : 0, level: profile.name ? 'ok' : 'look',
    title: profile.name ? 'Name found' : 'We could not tell which line is your name',
    detail: profile.name ?? 'Put your name alone on the first line, larger than the rest.',
  });

  const kinds = new Set(profile.sections.map((s) => s.kind));
  const missing = [!kinds.has('education') && 'Education', !kinds.has('skills') && 'Skills', !kinds.has('experience') && !kinds.has('projects') && 'Experience or Projects'].filter(Boolean) as string[];
  const odd = oddHeadings(rows);
  add({
    id: 'headings', group: 'details', points: 9, part: 1 - missing.length / 3, level: missing.length > 1 ? 'fix' : missing.length ? 'look' : 'ok',
    rows: missing.length ? odd : undefined,
    title: missing.length ? `No clear heading for: ${missing.join(', ')}` : 'Standard headings found',
    detail: missing.length ? 'Software sorts your resume by its headings. Use the plain word on its own line, not something creative like “My journey”.' : 'Education, skills, and experience or projects.',
  });

  if (odd.length && !missing.length) {
    add({
      id: 'odd-headings', group: 'details', points: 2, part: 0, level: 'look',
      title: `Software may not know ${plural(odd.length, 'this heading', 'these headings')}`,
      detail: 'Use the plain word instead: Experience, Projects, Certifications, Achievements.',
      examples: odd.slice(0, 3).map((i) => rows[i].text), rows: odd,
    });
  }

  if (kinds.has('experience')) {
    const dated = profile.experience.some((e) => e.dates);
    add({
      id: 'dates', group: 'details', points: 3, part: dated ? 1 : 0, level: dated ? 'ok' : 'look',
      title: dated ? 'Your work has dates' : 'No dates found for your work experience',
      detail: dated ? 'Software uses them to count your experience.' : 'Software uses dates to count your experience. Write them like “Jun 2025 - Aug 2025” beside each job or internship.',
    });
  }

  add({
    id: 'city', group: 'details', points: 2, part: profile.city ? 1 : 0, level: profile.city ? 'ok' : 'look',
    title: profile.city ? 'City found' : 'No city at the top',
    detail: profile.city ?? 'Recruiters often search by place. Add your city beside your phone number. You do not need the full address.',
  });

  const behind = (f.links ?? []).filter((l) => /linkedin\.com\/in|github\.com/i.test(l) && !profile.links.some((p) => l.toLowerCase().includes(p.toLowerCase())));
  if (behind.length) {
    const names = [...new Set(behind.map((l) => (/linkedin/i.test(l) ? 'LinkedIn' : 'GitHub')))];
    add({
      id: 'links', group: 'details', points: 2, part: 0, level: 'look',
      title: `Your ${list(names)} ${plural(names.length, 'link is', 'links are')} hidden behind a word or icon`,
      detail: 'The address is lost when software takes only the text. Write it out:',
      examples: [...new Set(behind)].slice(0, 2).map((l) => l.replace(/^https?:\/\/(?:www\.)?|\/$/g, '')),
    });
  }

  /* ---------- Does it say what you did ---------- */
  const points = bulletPoints(rows, profile.sections);
  const hasWork = kinds.has('experience') || kinds.has('projects');
  if (points.length < 5 && hasWork) {
    add({
      id: 'bullets', group: 'wording', points: 7, part: points.length * 0.15, level: 'look',
      title: points.length ? `Only ${points.length} bullet ${plural(points.length, 'point', 'points')} about your work` : 'No bullet points about your work',
      detail: 'Give each job or project two to four short bullet points: what you built or did, with which tool, and what came of it.',
    });
  } else if (points.length >= 5) {
    add({ id: 'bullets', group: 'wording', points: 7, part: 1, level: 'ok', title: `${points.length} bullet points about your work`, detail: 'Easier to scan than a paragraph.' });
  }

  // Lines without a bullet mark can start badly too
  const marked = new Set(points.flatMap((p) => p.rows));
  const loose = where((t) => WEAK.test(t)).filter((i) => !marked.has(i)).map((i): Point => ({ text: rows[i].text, rows: [i] }));
  const weak = [...points.filter((p) => WEAK.test(p.text)), ...loose];
  if (points.length || weak.length) {
    const share = weak.length / Math.max(points.length + loose.length, 1);
    add({
      id: 'weak', group: 'wording', points: 12, part: Math.max(0, 1 - share * 1.6), level: weak.length ? (share > 0.4 ? 'fix' : 'look') : 'ok',
      title: weak.length ? `${weak.length} ${plural(weak.length, 'line starts', 'lines start')} with words like “worked on” or “helped”` : 'Lines start with what you did',
      detail: weak.length ? 'They hide your part in it. Start with the action: built, tested, sold, wrote, organised. Then say what came of it.' : 'No “worked on” or “responsible for”.',
      examples: weak.slice(0, 3).map((p) => short(p.text)), rows: weak.flatMap((p) => p.rows),
    });
  }

  if (points.length >= 3) {
    const plain = points.filter((p) => !hasFigure(p.text));
    const share = 1 - plain.length / points.length;
    const good = share >= 0.35;
    add({
      id: 'numbers', group: 'wording', points: 10, part: Math.min(1, share / 0.35), level: good ? 'ok' : 'look',
      title: `${points.length - plain.length} of your ${points.length} bullet points ${plural(points.length - plain.length, 'has', 'have')} a number`,
      detail: good ? 'Numbers make a claim easy to believe. Be ready to explain each one.' : 'Add real ones where you have them: users, marks, hours saved, team size. Never make one up, because interviewers ask. These have none:',
      examples: good ? undefined : plain.filter((p) => !WEAK.test(p.text)).slice(0, 2).map((p) => short(p.text)),
    });
    const long = points.filter((p) => p.text.split(/\s+/).length > 34);
    add({
      id: 'long', group: 'wording', points: 3, part: Math.max(0, 1 - (long.length / points.length) * 2), level: long.length ? 'look' : 'ok',
      title: long.length ? `${long.length} bullet ${plural(long.length, 'point is', 'points are')} too long` : 'Bullet points are short',
      detail: long.length ? 'Over about 35 words, people stop reading. Split each into two, or cut the setup and keep the result.' : 'Each can be read in a few seconds.',
      examples: long.slice(0, 1).map((p) => short(p.text)), rows: long.flatMap((p) => p.rows),
    });
    const firsts = new Map<string, number>();
    for (const p of points) {
      const w = /^[\p{L}-]+/u.exec(p.text)?.[0].toLowerCase();
      if (w && w.length > 3) firsts.set(w, (firsts.get(w) ?? 0) + 1);
    }
    const top = [...firsts].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 4 && top[1] / points.length > 0.3) {
      add({
        id: 'repeat', group: 'wording', points: 2, part: 0, level: 'look',
        title: `${top[1]} bullet points start with “${top[0]}”`,
        detail: 'It reads as if you did one thing. Name the actual work: designed, tested, fixed, trained, reported.',
      });
    }
  }

  const pages = r.pages;
  const junior = profile.experience.length <= 2;
  const thin = words < 130;
  const tooLong = (pages !== null && pages > 2) || words > 1100;
  const spill = pages !== null && pages > 1 && rows.some((x) => x.page) && rows.filter((x) => x.page === pages).length < 7;
  add({
    id: 'length', group: 'wording', points: 4, part: tooLong ? 0 : thin ? 0.3 : spill ? 0.6 : 1, level: tooLong || thin || spill ? 'look' : 'ok',
    title: tooLong ? `${pages && pages > 2 ? `${pages} pages` : `${words} words`} is too long` : thin ? `Only ${words} words` : spill ? `The last page has only a few lines` : `${pages ? `${pages} ${plural(pages, 'page', 'pages')}, ` : ''}${words} words`,
    detail: tooLong
      ? 'One page is usually enough with under two years of experience, and two is plenty for almost everyone.'
      : thin ? 'There is little here for software or a person to match. Add projects, coursework, part-time work or events you ran.' : spill ? 'Cut a few lines so it ends on the page before.' : junior && pages === 2 ? 'Fine, but one page is usually enough for a fresher.' : 'A good length.',
  });

  const wrong = new Map<string, string>();
  for (const w of text.match(/[\p{L}-]+/gu) ?? []) {
    const right = Object.hasOwn(SPELLING, w.toLowerCase()) ? SPELLING[w.toLowerCase()] : undefined;
    if (right && (!CONTEXT[w.toLowerCase()] || CONTEXT[w.toLowerCase()].test(text))) wrong.set(w.toLowerCase(), right);
  }
  add({
    id: 'spelling', group: 'wording', points: 4, part: wrong.size ? Math.max(0, 0.5 - wrong.size * 0.1) : 1, level: wrong.size ? 'fix' : 'ok',
    title: wrong.size ? `${wrong.size} spelling ${plural(wrong.size, 'mistake', 'mistakes')}` : 'No common spelling mistakes',
    detail: wrong.size ? 'Software searches for the right spelling, and people notice. We know only common mistakes, so run a full spell check too.' : 'We know only the common ones, so run a full spell check too.',
    examples: [...wrong].slice(0, 5).map(([a, b]) => `${a} → ${b}`),
    rows: wrong.size ? where((t) => (t.toLowerCase().match(/[\p{L}-]+/gu) ?? []).some((w) => wrong.has(w))) : undefined,
  });

  const id = ID_NUMBER.test(text);
  const priv = PRIVATE.filter(([, re]) => re.test(seen));
  add({
    id: 'private', group: 'wording', points: 5, part: id ? 0 : priv.length ? 0.3 : 1, level: id ? 'fix' : priv.length ? 'look' : 'ok',
    title: id ? 'There is an Aadhaar, PAN or passport number' : priv.length ? `Private details: ${list(priv.map(([n]) => n))}` : 'No private details',
    detail: id ? 'Take it out today. Resumes get forwarded to people you never meet, and these numbers can be misused.' : priv.length ? 'Private companies rarely need these to decide on an interview. Take them out and use the space for a project.' : 'Nothing here that an employer should not have.',
    rows: id || priv.length ? where((t) => ID_NUMBER.test(t) || priv.some(([, re]) => re.test(t))) : undefined,
  });

  const cliches = [...new Set((seen.match(CLICHE) ?? []).map((c) => c.toLowerCase()))];
  const generic = where((t) => OBJECTIVE.test(t));
  const declared = kinds.has('declaration') || /\bhereby declare\b/i.test(seen);
  const filler = cliches.length + generic.length + (declared ? 1 : 0);
  add({
    id: 'filler', group: 'wording', points: 5, part: filler ? Math.max(0, 0.7 - filler * 0.2) : 1, level: filler ? 'look' : 'ok',
    title: filler ? 'Some lines say nothing about you' : 'No empty phrases',
    detail: filler
      ? [cliches.length ? `Anyone can write ${list(cliches.slice(0, 3).map((c) => `“${c}”`))}. Show it with something you did.` : '', generic.length ? 'Change the objective to one line on what you can do and the role you want.' : '', declared ? 'The declaration at the end is not needed. Remove it unless the company asks for one.' : ''].filter(Boolean).join(' ')
      : 'No “hard-working team player” and no old-style declaration.',
    rows: filler ? [...new Set([...generic, ...where((t) => new RegExp(CLICHE.source, 'i').test(t) || /\bhereby declare\b/i.test(t))])] : undefined,
  });

  return finish(profile, out);
}

const NAMES: Record<Group, string> = { reading: 'Can software read it', details: 'Can it find your details', wording: 'Does it say what you did' };
const ORDER: Record<Level, number> = { fix: 0, look: 1, ok: 2 };

/** Whole numbers that still add up to the total a person sees. */
function wholeParts(parts: number[], total: number): number[] {
  const out = parts.map((p) => Math.floor(p + 1e-6));
  const order = parts.map((p, i) => [p - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; out.reduce((a, b) => a + b, 0) < total && k < order.length; k += 1) out[order[k][1]] += 1;
  return out;
}

/** Checks that did not apply are left out, and the rest are scaled so a perfect resume always gets 100. */
function finish(profile: Profile, made: Make[]): Report {
  const total = made.reduce((a, m) => a + m.points, 0);
  const findings = made
    .map(({ part, points, ...m }): Finding => ({ ...m, points: (points / total) * 100, got: ((points * part) / total) * 100, examples: m.examples?.length ? m.examples : undefined, rows: m.rows?.length ? m.rows : undefined }))
    .sort((a, b) => ORDER[a.level] - ORDER[b.level] || b.points - b.got - (a.points - a.got));
  const ids = (Object.keys(NAMES) as Group[]).filter((g) => findings.some((f) => f.group === g));
  const sum = (g: Group, k: 'points' | 'got') => findings.filter((f) => f.group === g).reduce((a, f) => a + f[k], 0);
  // Rounded down, so 100 is only shown when nothing is left to fix
  const score = Math.floor(findings.reduce((a, f) => a + f.got, 0) + 1e-6);
  const points = wholeParts(ids.map((g) => sum(g, 'points')), 100);
  const got = wholeParts(ids.map((g) => sum(g, 'got')), score);
  return {
    score,
    groups: ids.map((id, i) => ({ id, name: NAMES[id], points: points[i], got: Math.min(got[i], points[i]) })),
    findings,
    profile,
  };
}
