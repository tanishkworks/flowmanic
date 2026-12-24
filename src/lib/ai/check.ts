import { tidy } from '../jobs/text';

/**
 * Checks AI text against its sources before a real employer can see it. It is strict on purpose:
 * a rejected email costs one job, an invented fact costs the customer's reputation.
 */
export interface Sources {
  /** Resume plus the customer's answers: the only place facts about the customer may come from */
  customer: string;
  /** The job post, its title and company */
  job: string;
  /** Links the customer gave */
  links?: string[];
}

/** Skills that must be backed by the resume when the text claims them. */
const SKILLS =
  `python|java|javascript|typescript|c\\+\\+|c#|golang|rust|php|ruby|kotlin|swift|scala|matlab|sql|mysql|postgresql|mongodb|oracle|redis|excel|advanced excel|power bi|tableau|looker|sas|spss|pandas|numpy|scikit-learn|tensorflow|pytorch|machine learning|deep learning|nlp|computer vision|data science|statistics|spark|hadoop|kafka|airflow|etl|snowflake|databricks|dbt|react|react native|angular|vue|next\\.js|node\\.js|node|express|django|flask|fastapi|spring boot|spring|laravel|\\.net|html|css|tailwind|bootstrap|jquery|graphql|rest apis?|microservices|flutter|android|ios|unity|aws|azure|gcp|google cloud|docker|kubernetes|terraform|jenkins|ci/cd|linux|git|github|jira|selenium|cypress|playwright|postman|jmeter|manual testing|automation testing|figma|photoshop|illustrator|canva|premiere pro|after effects|autocad|solidworks|seo|sem|google ads|meta ads|facebook ads|google analytics|email marketing|content writing|copywriting|social media|influencer marketing|hubspot|salesforce|zoho|freshdesk|zendesk|crm|cold calling|lead generation|negotiation|tally|gst|sap|quickbooks|financial modell?ing|accounting|payroll|recruitment|sourcing|agile|scrum|six sigma|supply chain|procurement|logistics|teaching|french|german|spanish|japanese|mandarin`.split('|');
const SKILL_RES = SKILLS.map((s) => new RegExp(`(?<![a-z0-9+#.])${s}(?![a-z0-9+#])`, 'i'));

/** Words that may start with a capital without being a name. */
const PLAIN = new Set(
  `i i'm i've i'd i'll a an the my me we our you your it its this that these those there here he she they and or but so if as at by for from in into of on to with within without while when where which who what why how after before during since until also both each every all any some most more many much one two three first second third then than thus hello hi dear sir madam team hiring manager recruiter regards sincerely thanks thank please kindly application applying apply applied role position job opportunity company resume cv attached attachment enclosed through throughout currently recently previously additionally moreover furthermore however having being working worked built building created developed led managed handled completed studied learned learning looking interested excited happy keen available open given because based using used am is are was were be been have has had do did does can could would will should may might not no yes monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december india indian english hindi bachelor bachelors bachelor's master masters master's degree graduate fresher student alongside beyond across under over about such like`.split(/\s+/),
);

const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u2010-\u2015]/g, '-');
const words = (s: string) => new Set(norm(s).split(/[^a-z0-9+#']+/).flatMap((w) => [w, w.replace(/'s$/, ''), w.replace(/s$/, '')]).filter(Boolean));
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, '').replace(/\.0+$/, ''));
const COUNT: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', dozen: '12' };
/** Sentences where the writer speaks about themselves, so facts must come from the resume and not from the job post */
const ABOUT_ME = /\b(?:i|i've|i'm|i'd|my|me|we've|mine)\b/i;
const NOT_A_CLAIM = /\b(?:learn|grow|interested|interests? me|excited|keen|hope|would like|want to|looking forward|your|you|the role|this role|the job|position|asks?|needs?|requires?|posting|applying)\b/i;

/** Returns what is wrong, in plain words the AI can act on. Empty = fine. */
export function findProblems(text: string, src: Sources, words_?: { min: number; max: number }): string[] {
  const out: string[] = [];
  const t = norm(text);
  if (words_) {
    const n = text.split(/\s+/).filter(Boolean).length;
    if (n < words_.min || n > words_.max) out.push(`It has ${n} words. It must have ${words_.min} to ${words_.max}.`);
  }
  if (/\[[^\]]*\]|\{[^}]*\}|<[^>]*>|\bx{2,}\b|_{2,}|\b(?:your|candidate|company|hiring manager'?s?) name\b|\binsert\b|\blorem\b|\btbd\b|\bn\/a\b/i.test(text)) out.push('It contains a placeholder.');
  if (/[\u2013\u2014]/.test(text)) out.push('It contains a long dash. Use a comma or a full stop.');

  const own = (src.links ?? []).map((l) => norm(l).replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '')).filter(Boolean);
  for (const m of t.matchAll(/\bhttps?:\/\/\S+|\bwww\.\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|ai|co|dev|app|me|ly|info|xyz|tech)\b(?:\/\S*)?|\S+@\S+\.\S+/g)) {
    const link = m[0].replace(/^https?:\/\/(?:www\.)?|^www\./, '').replace(/[).,;:!?/]+$/, '');
    // A company called "Cars24.com" may be named, but only as the job post itself names it and never as a link
    const isName = !/[/@]/.test(link) && !/https?:|www\./.test(m[0]) && norm(src.job).includes(link);
    if (!isName && !own.includes(link)) out.push(`It contains a link or address that is not the customer's: ${link}.`);
  }

  const customerNumbers = new Set(numbers(src.customer));
  const allNumbers = new Set([...customerNumbers, ...numbers(src.job)]);
  const customerText = norm(src.customer);
  const allWords = new Set([...words(src.customer), ...words(src.job)]);
  const customerWords = words(src.customer);
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const claim = ABOUT_ME.test(sentence) && !NOT_A_CLAIM.test(sentence);
    const pool = claim ? customerNumbers : allNumbers;
    const spelled = [...sentence.toLowerCase().matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|dozen)\b(?=[\s-]+(?:\w+[\s-]+)?(?:years?|months?|projects?|internships?|clients?|people|members?|awards?|certifications?))/g)].map((m) => ({ shown: m[0], n: COUNT[m[1]] }));
    for (const { shown, n } of [...numbers(sentence).map((x) => ({ shown: x, n: x })), ...spelled]) {
      if (!pool.has(n) && !new RegExp(`\\b${shown.replace(/\./g, '\\.')}\\b`).test(customerText)) out.push(`The number "${shown}" is not in the ${claim ? 'resume' : 'resume or the job post'}.`);
    }
    for (const re of SKILL_RES) {
      const m = re.exec(sentence);
      if (!m || re.test(src.customer)) continue;
      if (claim) out.push(`"${m[0]}" is claimed as the customer's skill but is not in the resume.`);
      else if (!re.test(src.job)) out.push(`"${m[0]}" is not in the resume or the job post.`);
    }
    // Names: employers, colleges, products. Any capitalised word must exist in the sources.
    const tokens = sentence.trim().split(/\s+/);
    tokens.forEach((raw, i) => {
      const w = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#]+$/g, '');
      if (!/^[A-Z]/.test(w)) return;
      for (const part of w.split(/[^A-Za-z0-9+#'\u2019]+/).filter((p) => /^[A-Z]/.test(p))) {
        const key = norm(part).replace(/'s$/, '');
        if (PLAIN.has(key) || PLAIN.has(norm(part))) continue;
        // The first word of a sentence has a capital anyway. It is only suspicious when the next word has one too.
        if (i === 0 && !/[A-Z0-9]/.test(part.slice(1)) && !/^[A-Z]/.test(tokens[1] ?? '')) continue;
        const known = (set: Set<string>) => set.has(key) || set.has(key.replace(/s$/, ''));
        const worked = claim && /\b(?:at|for|with|from)\s+$/i.test(tokens.slice(0, i).join(' ') + ' ') && /\b(?:work|intern|job|employ|experience|studied|graduat|degree|project)/i.test(sentence);
        if (!known(worked ? customerWords : allWords)) out.push(`"${part}" is not in the ${worked ? 'resume' : 'resume or the job post'}.`);
      }
    });
  }
  return [...new Set(out)];
}

/** Small clean-ups that do not change meaning, done before the check. */
export function cleanText(s: string): string {
  return tidy(s.replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\*\*|__|^#+\s*/gm, ''));
}
