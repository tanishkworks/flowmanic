import { bulletPoints, hasFigure } from './checks';
import { rowsOf } from './profile';
import type { Report, ResumeText } from './types';

/** A piece of a rewritten line: our words, or a gap only the person can fill. */
export type Part = string | { gap: string };
export interface Better {
  before: string;
  after: Part[];
}

/** "Responsible for managing stock" says the same as "Managed stock". Nothing is claimed that was not there. */
const PAST: Record<string, string> = Object.fromEntries(
  `managing:Managed handling:Handled preparing:Prepared creating:Created making:Made building:Built developing:Developed designing:Designed testing:Tested writing:Wrote maintaining:Maintained updating:Updated checking:Checked organising:Organised organizing:Organized planning:Planned training:Trained teaching:Taught selling:Sold collecting:Collected analysing:Analysed analyzing:Analyzed cleaning:Cleaned monitoring:Monitored leading:Led conducting:Conducted running:Ran coordinating:Coordinated answering:Answered resolving:Resolved solving:Solved recording:Recorded processing:Processed reviewing:Reviewed generating:Generated scheduling:Scheduled tracking:Tracked verifying:Verified supervising:Supervised ordering:Ordered packing:Packed billing:Billed calling:Called editing:Edited`
    .split(' ').map((p) => p.split(':')),
);

/** What to ask for at the end of the line, by what the line is about. First match wins. */
const ASK: [RegExp, Part[]][] = [
  [/\b(?:reports?|dashboards?|analysis|spreadsheets?|mis)\b/i, [', used by ', { gap: 'who' }, ' every ', { gap: 'day, week or month' }]],
  [/\b(?:regression|classif\w*|predict\w*|machine learning|deep learning|neural)\b/i, [', right in ', { gap: 'what %' }, ' of test cases']],
  [/\bdata\b/i, [', covering ', { gap: 'how many' }, ' rows']],
  [/\b(?:sales|revenue|leads?|sold|selling|profit)\b/i, [', bringing in ', { gap: 'how much or how many' }]],
  [/\b(?:customers?|clients?|calls?|tickets?|quer(?:y|ies)|complaints?|patients?|invoices?|bills?|orders?)\b/i, [', about ', { gap: 'how many' }, ' a day']],
  [/\b(?:events?|fest|workshops?|seminars?|camps?|webinars?)\b/i, [', with ', { gap: 'how many' }, ' people attending']],
  [/\b(?:team|students?|volunteers?|interns?|staff)\b/i, [', a group of ', { gap: 'how many' }]],
  [/\b(?:app|application|website|web ?site|portal|system|platform|api|bot)\b/i, [', used by ', { gap: 'how many' }, ' people']],
];
const ANYTHING: Part[] = [', ', { gap: 'how many, how often, or what changed' }];

/** Ideas for the missing action word. The person picks, because only they know what they did. */
const VERBS: [RegExp, string][] = [
  [/\b(?:reports?|dashboards?|analysis|spreadsheets?)\b/i, 'Built, updated or checked'],
  [/\b(?:models?|app|application|website|project|system|software|api|portal|code)\b/i, 'Built, tested or fixed'],
  [/\b(?:events?|fest|workshops?|seminars?|camps?|meetings?)\b/i, 'Planned, ran or presented'],
  [/\b(?:customers?|clients?|calls?|sales|quer(?:y|ies))\b/i, 'Answered, sold or solved'],
];
const find = <T,>(list: [RegExp, T][], text: string) => list.find(([test]) => test.test(text))?.[1];
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Rewrites one line by fixed rules. Null when we have nothing honest to add. Rank 0 is the clearest improvement. */
export function improveLine(line: string): { after: Part[]; rank: number } | null {
  const text = line.trim().replace(/[\s.;,]+$/, '');
  const words = text.split(/\s+/).length;
  if (words < 3 || words > 28 || /[?:|]/.test(text)) return null;

  const tail = hasFigure(text) ? [] : (find(ASK, text) ?? ANYTHING);
  const join = (...parts: Part[]): Part[] => {
    const out: Part[] = [];
    for (const p of [...parts, ...tail]) {
      if (typeof p === 'string' && typeof out.at(-1) === 'string') out[out.length - 1] += p;
      else out.push(p);
    }
    return out;
  };
  const verb = (about: string): Part => ({ gap: find(VERBS, about) ?? 'Your action, such as made, checked or ran' });

  const duty = /^(?:(?:i )?was |were )?(?:responsible for|tasked with|responsibilities included|duties included|work(?:ed|ing) on)\s+(.+)$/i.exec(text);
  if (duty) {
    const [first, ...rest] = duty[1].split(' ');
    const past = PAST[first.toLowerCase()];
    if (past) return rest.length ? { after: join(`${past} ${rest.join(' ')}`), rank: 0 } : null;
    // Another -ing word, or a list of duties, is more than these rules can turn around
    if (/ing$/i.test(first)) return null;
    return { after: join(verb(duty[1]), ` ${duty[1]}`), rank: 1 };
  }
  const helped = /^(?:helped|helping|assisted|assisting)\s+(.+)$/i.exec(text)?.[1];
  if (helped) {
    const both = /^((?:the|a|my|our)\s.+?)\s+(?:with|in)\s+((?!\S+ing\b).+)$/i.exec(helped);
    if (both) return { after: join(verb(both[2]), ` ${both[2]} for ${both[1]}`), rank: 1 };
    const thing = /^(?:with|in)\s+((?!\S+ing\b).+)$/i.exec(helped)?.[1];
    return thing ? { after: join(verb(thing), ` ${thing}`), rank: 1 } : null;
  }
  if (/^(?:involved|participated|part|was|contributed|exposure|learn|gained|made use|did|work(?:ed|ing))\b/i.test(text)) return null;

  const mine = /^(?:i|we)\s+(?:have\s+)?(\p{Ll}+ed\s.+)$/iu.exec(text)?.[1];
  if (mine) return { after: join(upper(mine)), rank: 1 };
  // A good opening with no number: all it lacks is the result
  return tail.length && !/^(?:received|attended|completed|passed|scored|earned|learnt)\b/i.test(text) && /^\p{Lu}\p{Ll}*(?:ed|ote|an|ade|ew|uilt|aught)\s/u.test(text) ? { after: join(text), rank: 2 } : null;
}

/** Up to two of the person's own lines, rewritten. The ones with the most to gain come first. */
export function betterLines(resume: ResumeText, report: Report, most = 2): Better[] {
  const seen = new Set<string>();
  return bulletPoints(rowsOf(resume), report.profile.sections)
    .flatMap((p) => {
      const better = improveLine(p.text);
      return better ? [{ before: p.text, ...better }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .filter((b) => !seen.has(b.before) && seen.add(b.before))
    .slice(0, most)
    .map(({ before, after }) => ({ before, after }));
}
