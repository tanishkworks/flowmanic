/** Checks a resume in the visitor's browser. Nothing here sends the file anywhere. */

export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

export interface ResumeText {
  kind: 'pdf' | 'docx';
  /** Text in the order it is stored in the file. */
  text: string;
  /** Page count. Word files do not store one, so it is null for them. */
  pages: number | null;
  /** Share of left-hand lines (0 to 1) that have another line beside them. */
  splitRows: number;
  /** The lines as a person sees them, with side-by-side columns kept apart. Left out for Word files. */
  lines?: string[];
}

export type Level = 'fix' | 'look' | 'ok';

export interface Finding {
  id: string;
  level: Level;
  title: string;
  detail: string;
  examples?: string[];
}

export interface KeywordMatch {
  found: string[];
  missing: string[];
}

const GAP = 24;

/**
 * How much of the page looks like two columns. For each possible empty strip, it takes the lines on the left
 * and counts how many have a line beside them on the right. Returns the highest share found (0 to 1).
 */
export function splitRowShare(items: TextItem[], pageWidth: number): number {
  const rows = new Map<number, TextItem[]>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const key = Math.round(it.y / 3);
    rows.set(key, [...(rows.get(key) ?? []), it]);
  }
  let best = 0;
  for (let s = 0.22; s <= 0.7; s += 0.02) {
    const left = pageWidth * s;
    const right = left + GAP;
    const lefts: number[] = [];
    const rights: number[] = [];
    let crossed = 0;
    for (const row of rows.values()) {
      if (row.some((i) => i.x < right && i.x + i.width > left)) {
        crossed += 1;
        continue;
      }
      if (row.some((i) => i.x + i.width <= left)) lefts.push(row[0].y);
      const r = row.filter((i) => i.x >= right);
      // A date or city pushed to the right edge is normal in a one-column resume.
      if (r.length && Math.min(...r.map((i) => i.x)) <= pageWidth * 0.68) rights.push(row[0].y);
    }
    if (crossed / rows.size >= 0.3 || lefts.length < 5) continue;
    // The two sides rarely share a baseline, so a line within 9 points counts as beside it.
    const beside = lefts.filter((y) => rights.some((q) => Math.abs(q - y) <= 9)).length;
    if (beside >= 5) best = Math.max(best, beside / lefts.length);
  }
  return best;
}

/** One string per line of each column, so what stands in the left column cannot hide how a line on the right begins. */
export function columnLines(items: TextItem[]): string[] {
  const rows: TextItem[][] = [];
  for (const it of [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - it.y) <= 3) row.push(it);
    else rows.push([it]);
  }
  return rows.flatMap((row) => {
    const out: string[] = [];
    let end = -Infinity;
    for (const it of row.sort((a, b) => a.x - b.x)) {
      const last = out.length - 1;
      const gap = it.x - end;
      // A bullet mark stays with its text, however far it is pushed in
      if (last < 0 || (gap >= GAP && !/^\W+$/.test(out[last]))) out.push(it.str);
      else out[last] += (gap > 1 ? ' ' : '') + it.str;
      end = it.x + it.width;
    }
    return out.map((l) => l.replace(/\s+/g, ' ').trim());
  });
}

const HEADINGS: Record<string, RegExp> = {
  Education: /^\W*(education|academics?|academic (details|background|qualifications?)|qualifications?|educational (details|background|qualifications?))\b/im,
  Skills: /^\W*((technical|key|core|professional|soft) )?(skills|competencies)\b/im,
  'Experience or projects':
    /^\W*((work|professional|relevant|internship|industry) )?(experience|internships?|employment( history)?|projects?)\b|^\W*(academic|personal|key|major) projects?\b/im,
};

const WEAK = /^\W*(worked on|worked with|helped|assisted|responsible for|involved in|participated in|was part of|handled)\b/i;
const BULLET = /^\s*[•●▪◦‣∙·*–-]\s+/;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/i;
const PHONE = /(?:\+?91[\s-]?)?\(?\b[6-9]\d{4}\)?[\s-]?\d{5}\b|(?:\+?91[\s-]?)?\b[6-9]\d{2}[\s-]\d{3}[\s-]\d{4}\b|\+\d[\d\s-]{8,14}\d/;
/** Icon fonts and broken letters show up in these ranges. */
const BROKEN = /[\uE000-\uF8FF\uFFFD]/g;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function checkResume(r: ResumeText): Finding[] {
  const out: Finding[] = [];
  const text = r.text;
  const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

  if (words < 40) {
    return [
      {
        id: 'no-text',
        level: 'fix',
        title: words === 0 ? 'There is no text in this file' : `There are only ${words} words in this file`,
        detail:
          'Your resume is probably saved as a picture, which happens with scans and some design apps. Software that reads text will find almost nothing. Open the original and export it again as a PDF with selectable text.',
      },
    ];
  }

  if (r.splitRows >= 0.5) {
    out.push({
      id: 'columns',
      level: 'fix',
      title: 'It looks like two columns',
      detail:
        'Some software reads straight across the page and mixes the two sides into one sentence. Move everything into one column. Check the text below to see how yours comes out.',
    });
  } else if (r.kind === 'pdf') {
    out.push({ id: 'columns', level: 'ok', title: 'No second column spotted', detail: 'Check the text below to be sure the lines come out in the right order.' });
  }

  const email = EMAIL.test(text);
  const phone = PHONE.test(text);
  if (!email || !phone) {
    out.push({
      id: 'contact',
      level: 'fix',
      title: !email && !phone ? 'No email or phone number found' : !email ? 'No email address found' : 'No phone number found',
      detail:
        'It may be missing, inside a picture, or in a Word header, which some software skips. Type it as normal text at the top of the page.',
    });
  } else {
    out.push({ id: 'contact', level: 'ok', title: 'Email and phone number found', detail: 'Both can be read as text.' });
  }

  const seen = r.lines?.join('\n') ?? text;
  const missing = Object.entries(HEADINGS)
    .filter(([, re]) => !re.test(seen) && !re.test(text))
    .map(([name]) => name);
  if (missing.length) {
    out.push({
      id: 'headings',
      level: 'look',
      title: `No clear heading for: ${missing.join(', ')}`,
      detail: 'Use plain headings on their own line, such as Education, Skills, Projects or Experience.',
    });
  } else {
    out.push({ id: 'headings', level: 'ok', title: 'Standard headings found', detail: 'Education, skills, and experience or projects.' });
  }

  const broken = text.match(BROKEN)?.length ?? 0;
  if (broken) {
    out.push({
      id: 'icons',
      level: 'look',
      title: `${broken} ${plural(broken, 'symbol does', 'symbols do')} not come out as text`,
      detail: 'These are usually icons for phone, email or skills. Replace each one with a word.',
    });
  }

  const lines = seen.split('\n').map((l) => l.trim()).filter(Boolean);
  const weak = lines.filter((l) => WEAK.test(l));
  if (weak.length) {
    out.push({
      id: 'weak',
      level: 'look',
      title: `${weak.length} ${plural(weak.length, 'line starts', 'lines start')} with words like “worked on” or “helped”`,
      detail: 'Start with what you did: built, tested, sold, wrote, organised. Then say what came of it.',
      examples: weak.slice(0, 3).map((l) => (l.length > 140 ? `${l.slice(0, 139)}…` : l)),
    });
  }

  const bullets = lines.filter((l) => BULLET.test(l));
  const numbered = bullets.filter((l) => /\d/.test(l));
  if (bullets.length >= 4 && numbered.length / bullets.length < 0.25) {
    out.push({
      id: 'numbers',
      level: 'look',
      title: `${numbered.length} of your ${bullets.length} bullet points ${plural(numbered.length, 'has', 'have')} a number`,
      detail: 'Add real ones where you have them: users, marks, hours saved, team size. Never make one up, because interviewers ask.',
    });
  }

  if (r.pages !== null && r.pages > 2) {
    out.push({
      id: 'length',
      level: 'look',
      title: `${r.pages} pages`,
      detail: 'One page is usually enough with under two years of experience.',
    });
  }

  const order: Record<Level, number> = { fix: 0, look: 1, ok: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** Skills we look for in a job post. Names with other spellings list them after a bar. */
const SKILLS = `Java|Core Java;JavaScript|JS;TypeScript;Python;C++;C#;Golang;PHP;Ruby;Kotlin;Swift;SQL;MySQL;PostgreSQL|Postgres;MongoDB;Oracle;Redis;HTML|HTML5;CSS|CSS3;React|ReactJS|React.js;Angular;Vue|Vue.js|VueJS;Node.js|NodeJS|Node;Express|Express.js;Next.js|NextJS;Spring Boot;Spring;Hibernate;Django;Flask;FastAPI;Laravel;.NET|ASP.NET;REST API|REST APIs|RESTful|RESTful APIs;GraphQL;Microservices;Data Structures|DSA;OOP|OOPs|Object Oriented Programming|Object-Oriented Programming;DBMS;Operating Systems;Git|GitHub;Docker;Kubernetes;Jenkins;CI/CD;AWS;Azure;GCP|Google Cloud;Linux;Android;iOS;Flutter;React Native;Selenium;Manual Testing;Automation Testing;API Testing;Postman;JIRA;Agile;Scrum;Machine Learning;Deep Learning;NLP;Pandas;NumPy;TensorFlow;PyTorch;Statistics;Data Analysis|Data Analytics;Data Visualization|Data Visualisation;Power BI;Tableau;Excel|MS Excel|Microsoft Excel|Advanced Excel;Pivot Tables;VLOOKUP;PowerPoint|MS PowerPoint;MS Office|Microsoft Office;Google Sheets;Tally|Tally ERP|Tally Prime;GST;TDS;Accounting;Bookkeeping;Accounts Payable;Accounts Receivable;Bank Reconciliation;Auditing;Financial Modelling|Financial Modeling;Financial Analysis;SAP;CRM;Salesforce;HubSpot;Zoho;Sales;Inside Sales;Business Development;Lead Generation;Cold Calling;Negotiation;Customer Support|Customer Service;Voice Process;Non-Voice;Email Support;Chat Support;Typing;Communication Skills;Hindi;SEO;SEM;Google Ads;Meta Ads|Facebook Ads;Google Analytics;Social Media Marketing|Social Media;Content Writing;Copywriting;Email Marketing;Canva;Photoshop;Illustrator;Figma;Video Editing;Premiere Pro;UI/UX|UX Design;Recruitment|Talent Acquisition;Sourcing;Onboarding;Payroll;Operations;Supply Chain;Logistics;Inventory Management;Procurement;AutoCAD;SolidWorks;CATIA;ANSYS;MATLAB;PLC;Embedded Systems|Embedded C;VLSI;Verilog;IoT;Networking;CCNA;Cybersecurity|Cyber Security`
  .split(';')
  .map((s) => s.split('|'));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const has = (text: string, names: string[]) =>
  names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}+#.])${esc(n)}(?![\\p{L}\\p{N}+#]|\\.\\p{L})`, 'iu').test(text));

/** Skills named in the job post, split by whether the resume names them too. */
export function matchJobPost(resume: string, jobPost: string): KeywordMatch {
  // Spring Boot already covers Spring, so do not list it twice.
  const named = SKILLS.filter((s) => has(jobPost, s));
  const wanted = named.filter((s) => s[0] !== 'Spring' || !named.some((n) => n[0] === 'Spring Boot'));
  return {
    found: wanted.filter((s) => has(resume, s)).map((s) => s[0]),
    missing: wanted.filter((s) => !has(resume, s)).map((s) => s[0]),
  };
}

export async function readResume(file: File): Promise<ResumeText> {
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.docx$/i.test(file.name)) {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.extractRawText({ arrayBuffer: data.buffer as ArrayBuffer });
    return { kind: 'docx', text: value.replace(/\n{2,}/g, '\n').trim(), pages: null, splitRows: 0 };
  }
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(data);
  const parts: string[] = [];
  const lines: string[] = [];
  let splitRows = 0;
  for (let n = 1; n <= Math.min(pdf.numPages, 10); n += 1) {
    const page = await pdf.getPage(n);
    const width = page.getViewport({ scale: 1 }).width;
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    let text = '';
    let lastY: number | null = null;
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const [, , , , x, y] = it.transform as number[];
      if (it.str.trim()) {
        items.push({ str: it.str, x, y, width: it.width });
        if (lastY !== null && Math.abs(y - lastY) > 3 && !text.endsWith('\n')) text += '\n';
        lastY = y;
      }
      text += it.str;
      if (it.hasEOL && !text.endsWith('\n')) text += '\n';
    }
    splitRows = Math.max(splitRows, splitRowShare(items, width));
    lines.push(...columnLines(items));
    parts.push(text.trim());
  }
  return { kind: 'pdf', text: parts.join('\n').trim(), pages: pdf.numPages, splitRows, lines };
}
