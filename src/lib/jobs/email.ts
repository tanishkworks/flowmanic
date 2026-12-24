/**
 * Finds the address a job post gives for APPLICATIONS. Most addresses in job posts are for something else:
 * disability accommodation, scam warnings, privacy requests, recruiters, press. When in doubt, the answer is null.
 */

const EMAIL = /[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;

/** Mailboxes that never take applications, whatever the sentence says. */
const BAD_LOCAL =
  /^(?:no-?reply|do-?not-?reply|donotreply|privacy|data-?privacy|data-?protection|dpo|gdpr|legal|compliance|ethics|grievance|accommodations?|accessib\w*|disabilit\w*|reasonable\w*|adjustments?|ada|eeo\w*|inclusion|diversity|security|infosec|fraud|scam|abuse|phish\w*|report\w*|verify|verification|trust|safety|press|media|pr|news|newsroom|communications|investors?|ir|sales|billing|invoices?|accounts?|webmaster|postmaster|mailer-daemon|support|helpdesk|help|customer-?(?:care|service|support)|feedback|complaints?|unsubscribe)(?:$|[._+-])|(?:^|[._+-])(?:no-?reply|donotreply|privacy|accommodations?|accessibility|fraud|phishing|scam|eeo|gdpr|dpo)(?:$|[._+-])/i;
const JOINED_BAD_LOCAL = /accommodation|accessibilit|disabilit|recruitmentfraud|fraudalert|noreply|privacy|dataprotection/i;
const BAD_DOMAIN = /(?:^|\.)(?:example\.(?:com|org|net)|test\.com|domain\.com|company\.com|yourcompany\.com|email\.com|sentry\.io)$/i;

/** Words that show the address is for something other than applying. */
const NEGATIVE = new RegExp(
  [
    'accommodat', 'disabilit', 'disabled', 'accessib', 'special needs', 'adjustments?\\b', 'assistive', 'assistance', 'require (?:any )?support', 'need(?:s|ing)? help', 'impairment',
    'fraud', 'scam', 'phish', 'imperson', 'suspicious', 'fake', 'imposter', 'impostor', 'unauthori[sz]ed', 'legitima', 'authentic', 'genuine', 'verif(?:y|ied|ication)', 'beware', 'caution', 'be aware',
    'never (?:ask|request|charge|contact)', '(?:do|does|will|would) not (?:ask|request|charge|solicit|contact)', "(?:don't|doesn't|won't) (?:ask|request|charge|contact)", 'official (?:e-?mail|domain|company|communication|channel)', 'payment', 'security deposit',
    'only (?:come|comes|be sent|contact|email|use|reach|from)', '(?:come|comes|sent|email(?:s|ed)?|contact(?:ed)?|communicat\\w+|messages?|reach(?:ing)? out) (?:only |directly |solely |exclusively )?(?:to you )?from', 'ending (?:in|with)', 'ends? (?:in|with)',
    'report\\b(?!\\w* to\\b)', 'report (?:it|this|any|them|such)', 'privacy', 'personal (?:data|information)', 'data protection', 'gdpr', 'delete your', 'withdraw', 'legal\\b', 'complian', 'grievance', 'complain',
    'press\\b', 'media (?:enquir|inquir|quer|contact)', 'investor', 'unsubscribe', 'unsolicited', 'staffing (?:agenc|firm|partner)', 'recruitment agenc', 'recruiting agenc', '(?:search|third.party) (?:agenc|firm)', 'agencies', 'vendor',
    'quer(?:y|ies)', 'questions?\\b', 'inquir(?:y|ies)', 'enquir(?:y|ies)', 'concerns?\\b', 'difficult', 'trouble', 'technical issue', 'issues? (?:with|when|while|submitting|applying)', 'problems?\\b', 'unable to', 'status of', 'feedback',
    '(?:do not|don.t|never|cannot|can.t|not) (?:\\w+ ){0,3}(?:send|share|submit|e-?mail|apply|accept|forward|consider)', '(?:sent|submitted|received|made|applications?) (?:\\w+ ){0,3}(?:by|via|through|over|to) (?:e-?mail|this address|the above)[^.]{0,40}(?:not|won.t|ignored|rejected|disregarded)', 'will not be (?:considered|accepted|reviewed|processed)', 'refer(?:ral)? (?:a|your) friend',
  ].join('|'),
  'i',
);

const MATERIAL = "(?:resum[eé]s?|r[eé]sum[eé]s?|cv'?s?|c\\.v\\.?|curriculum vitae|bio-?data|applications?|profiles?|portfolios?|cover letters?|work samples?)";
const VERB = '(?:send|sending|share|sharing|e-?mail|mail|forward|submit|drop|shoot|write|apply|applying|post|reach|whatsapp)';
/** The part of the sentence before the address must invite an application. */
const INVITE_BEFORE = [
  new RegExp(`\\b${VERB}\\b[^@]{0,140}\\b${MATERIAL}(?![a-z])[^@]{0,120}$`, 'i'),
  new RegExp(`\\b${MATERIAL}(?![a-z])[^@]{0,100}\\b(?:to|at|on|via|with|sent|shared|mailed|e-?mailed)\\b[^@]{0,60}$`, 'i'),
  /\b(?:to apply|how to apply|apply (?:now|here|at|to|via|by|on|through|with|directly|today|for)|applications? (?:to|at|via|by))\b[^@]{0,100}$/i,
  /\binterested\b[^@]{0,100}\b(?:write|e-?mail|mail|reach|contact|send|connect|dm)\b[^@]{0,80}$/i,
];
/** "Email jobs@x.com with your resume" puts the invitation after the address. */
const INVITE_AFTER = new RegExp(`^[^@]{0,30}\\b(?:with|and (?:attach|include|share|send)|along with|attaching|including)\\b[^@]{0,60}\\b${MATERIAL}(?![a-z])`, 'i');
const VERB_BEFORE = new RegExp(`\\b${VERB}\\b[^@]{0,60}$`, 'i');

function sentences(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => line.split(/(?<=[.!?;])\s+(?=[^a-z]|e-?mail|apply|send)/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Whether an address could take applications at all, judged by the address alone. */
export function isUsableApplyAddress(email: string): boolean {
  const [local, domain] = email.toLowerCase().split('@');
  if (!local || !domain || email.length > 200) return false;
  if (/\.(?:png|jpe?g|gif|svg|webp|pdf)$/.test(domain)) return false;
  return !BAD_LOCAL.test(local) && !JOINED_BAD_LOCAL.test(local) && !BAD_DOMAIN.test(domain);
}

export function extractApplyEmail(text: string): { email: string; evidence: string } | null {
  if (!text.includes('@')) return null;
  const parts = sentences(text);
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i];
    if (!s.includes('@')) continue;
    for (const m of s.matchAll(EMAIL)) {
      const email = m[0].toLowerCase().replace(/[.-]+$/, '');
      if (!isUsableApplyAddress(email)) continue;
      const prev = parts[i - 1] ?? '';
      const next = parts[i + 1] ?? '';
      if (NEGATIVE.test(s) || NEGATIVE.test(prev)) continue;
      // "This address is only for accommodation requests" straight after the address
      if (/\b(?:this|the above) (?:e-?mail|address|inbox|mailbox|id|contact)\b/i.test(next) && (NEGATIVE.test(next) || /\bonly\b/i.test(next))) continue;
      if (/\b(?:applications?|resumes?|cvs?)\b/i.test(next) && NEGATIVE.test(next) && /\bnot\b|n't/i.test(next)) continue;

      let before = s.slice(0, m.index).replace(EMAIL, ' ');
      const after = s.slice(m.index + m[0].length).replace(EMAIL, ' ');
      // A bare "Email: jobs@x.com" line only counts together with the line above it
      const bare = /^\W*(?:(?:e-?mail|mail)(?: ?(?:id|address|us|to|at))?|contact|to|at|address)?\W*$/i.test(before);
      if (bare) before = `${prev.replace(EMAIL, ' ')} ${before}`;
      const invited = INVITE_BEFORE.some((r) => r.test(before)) || (VERB_BEFORE.test(before) && INVITE_AFTER.test(after));
      if (!invited) continue;
      return { email, evidence: (bare && prev ? `${prev} ${s}` : s).slice(0, 500) };
    }
  }
  return null;
}
