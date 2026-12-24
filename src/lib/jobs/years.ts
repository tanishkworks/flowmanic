/** Reads the experience a job asks for from its title and text. null means the post does not say. */
export interface Years {
  min: number | null;
  max: number | null;
}

const WORD: Record<string, string> = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', twelve: '12', fifteen: '15' };
const NUM = '(\\d{1,2}(?:\\.\\d)?)';
const UNIT = '(years?|yrs?|yoe|months?|mos?)\\b';
const RANGE = new RegExp(`${NUM}\\s*\\+?\\s*(?:years?|yrs?|months?)?\\s*(?:-|–|—|to|and|~)\\s*${NUM}\\s*\\+?\\s*\\(?${UNIT}`, 'gi');
const SINGLE = new RegExp(`${NUM}\\s*(\\+|plus\\b|or more\\b)?\\s*(?:\\+)?\\s*\\(?${UNIT}\\)?\\s*(\\+|plus\\b|or more\\b)?`, 'gi');
const FIELD = /\b(?:experience|exp)\b[^\n\d]{0,30}[:\-–]\s*(\d{1,2}(?:\.\d)?)\s*(?:-|–|to)\s*(\d{1,2}(?:\.\d)?)\b/i;
/** Numbers of years that are not about the candidate's experience */
const NOT_EXPERIENCE = /\b(?:years? of age|years? old|age(?:d)?\b|found(?:ed|ing)|for (?:over|more than|the (?:past|last))|over the (?:past|last|next)|(?:in|within) the (?:last|past|next)|history|warranty|bond|contract (?:period|duration|of)|tenure of|full.?time education|years? (?:of )?(?:full.time )?(?:degree|education|stud(?:y|ies)|schooling|program|course|diploma)|our \w+|we have|anniversar|every|per year|since|vesting|passed out|notice)/i;
const ABOUT = /experience|exp\b|expertise|working|work\b|background|hands.on|relevant|minimum|at least|required|qualification|track record|in (?:a|an|the|sales|software|customer|digital|similar)/i;

export function parseYears(title: string, text: string): Years {
  const fromTitle = explicit(title, true);
  if (fromTitle) return fromTitle;
  const intern = /\b(?:intern|interns|internship|apprentice(?:ship)?|trainee)\b/i.test(title);
  const body = text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)\b(?=[\s(+)\d-]{0,8}(?:to\b|-|–|\+|years?|yrs?|months?))/gi, (w) => WORD[w.toLowerCase()]);
  if (intern) return { min: 0, max: 1 };

  const asked = explicit(body, false);
  const freshersOk =
    /\b(?:freshers?|fresh graduates?|recent graduates?|new grads?|entry.level (?:role|position|job|opportunity))\b/i.test(`${title}\n${body}`) &&
    !/\b(?:no|not|non|except|excluding)\b[^.\n]{0,25}\bfreshers?\b|\bfreshers?\b[^.\n]{0,30}\b(?:not|do not|don't|need not|excuse)\b/i.test(body);
  if (asked) {
    // "0-2 years, freshers welcome" and "1+ years, freshers can also apply"
    if (freshersOk && (asked.min ?? 0) <= 2) return { min: 0, max: asked.max };
    return asked;
  }
  if (freshersOk || /\b(?:no|without) (?:prior |previous |any )?(?:work )?experience (?:is )?(?:required|needed|necessary)\b/i.test(body)) return { min: 0, max: null };
  return fromSeniority(title);
}

function explicit(s: string, isTitle: boolean): Years | null {
  const found: { min: number; max: number | null; at: number }[] = [];
  const covered: [number, number][] = [];
  const toYears = (n: string, unit: string) => (/^mo/i.test(unit) ? Math.round((Number(n) / 12) * 10) / 10 : Number(n));
  const relevant = (start: number, end: number) => {
    if (isTitle) return true;
    const lineStart = Math.max(s.lastIndexOf('\n', start - 1) + 1, start - 90);
    const nl = s.indexOf('\n', end);
    const lineEnd = Math.min(nl < 0 ? s.length : nl, end + 90);
    const around = s.slice(lineStart, lineEnd);
    const near = s.slice(Math.max(lineStart, start - 28), Math.min(lineEnd, end + 22));
    if (NOT_EXPERIENCE.test(near)) return false;
    if (ABOUT.test(around)) return true;
    // "5+ years in payments" and a line that is only "6 to 10 years"
    if (/\+|–|-| to /.test(s.slice(start, end)) && (/^\s*(?:in|of|as|with|leading|managing)\b/i.test(s.slice(end, end + 12)) || around.trim().length <= end - start + 6)) return true;
    // A heading such as "Experience" on the line above
    return /experience|requirement|qualification/i.test(s.slice(Math.max(0, lineStart - 40), lineStart));
  };
  for (const m of s.matchAll(RANGE)) {
    const a = toYears(m[1], m[3]);
    const b = toYears(m[2], m[3]);
    const end = m.index + m[0].length;
    covered.push([m.index, end]);
    if (b >= a && b <= 40 && relevant(m.index, end)) found.push({ min: a, max: b, at: m.index });
  }
  for (const m of s.matchAll(SINGLE)) {
    const end = m.index + m[0].length;
    if (covered.some(([x, y]) => m.index < y && end > x)) continue;
    const n = toYears(m[1], m[3]);
    if (n > 30 || !relevant(m.index, end)) continue;
    const upTo = /(?:up ?to|less than|under|maximum|max\.?)\s*$/i.test(s.slice(Math.max(0, m.index - 14), m.index));
    found.push(upTo ? { min: 0, max: n, at: m.index } : { min: n, max: null, at: m.index });
  }
  if (!found.length) {
    const f = FIELD.exec(s);
    if (f && Number(f[2]) >= Number(f[1])) return { min: Number(f[1]), max: Number(f[2]) };
    return null;
  }
  // Several figures ("5+ years in total, 2+ with SQL"): the highest minimum is what the job really asks
  found.sort((x, y) => y.min - x.min || x.at - y.at);
  return { min: found[0].min, max: found[0].max };
}

/** No figure in the post: a clearly senior title still says the job is not for a beginner. */
function fromSeniority(title: string): Years {
  const t = title.toLowerCase();
  if (/\b(?:fresher|graduate|gte|get|entry.level|junior|jr)\b/.test(t)) return { min: 0, max: null };
  if (/\b(?:director|vp|avp|svp|vice president|head|chief|cto|cfo|president|partner)\b/.test(t) && !/\b(?:business|hr|channel) partner\b/.test(t)) return { min: 10, max: null };
  if (/\b(?:principal|staff|architect|distinguished|fellow)\b/.test(t) && !/\bstaff (?:nurse|accountant)\b/.test(t)) return { min: 8, max: null };
  if (/\b(?:gm|agm|dgm)\b/.test(t)) return { min: 8, max: null };
  if (/\bteam lead(?:er)?\b|\btl\b/.test(t)) return { min: 2, max: null };
  if (/\b(?:senior|sr|lead|specialist iii|iii|iv|sde.?[23]|expert)\b/.test(t) && !/\blead gen/.test(t)) return { min: 4, max: null };
  if (/\bmanager\b/.test(t) && !/\b(?:relationship|social media|community|account|sales|branch|territory|area|assistant)\b/.test(t)) return { min: 4, max: null };
  if (/\b(?:manager|supervisor)\b/.test(t) && !/\b(?:relationship|social media|community)\b/.test(t)) return { min: 2, max: null };
  return { min: null, max: null };
}
