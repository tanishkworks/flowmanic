import type { ReplyKind } from '@/lib/apply/types';

export interface IncomingMail {
  from: string;
  subject: string;
  text: string;
  /** Header names in lower case. */
  headers: Record<string, string>;
}

/** What the person wrote now, without the earlier emails quoted below it. */
export function newText(text: string): string {
  const cut = text.search(/^[ \t]*(?:On [^\n]{5,200}(?:\n[^\n]{0,200})? wrote:|-{2,} ?(?:Original|Forwarded) Message|From: [^\n]+|_{10,})/im);
  return (cut < 0 ? text : text.slice(0, cut))
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('>'))
    .join('\n')
    .trim();
}

function sentences(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .split(/[.!?]+\s|\n\s*\n/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 200);
}

const CONDITION = /\b(if|unless|in case|should (you|your)|shortlisted candidates|only shortlisted|once (we|your))\b/;
const INVITE =
  /\b(interview|shortlisted|assessment|coding (test|round)|test link|schedule|scheduled|availability|next round|offer letter|speak with you|call you|meet you|google meet|zoom)\b/;
const RECEIVED =
  /\b(received your (job )?(application|resume|cv|profile|email|e-mail|message)|thank you for (applying|your application|your interest)|automated (message|response|reply|email)|auto-?generated|(do not|don't) reply to this)\b/;

function invites(mail: IncomingMail, fresh: string): boolean {
  return INVITE.test(mail.subject.toLowerCase()) || sentences(fresh).some((s) => INVITE.test(s) && !CONDITION.test(s));
}

function isBounce(mail: IncomingMail): boolean {
  const type = mail.headers['content-type']?.toLowerCase() ?? '';
  const daemon = /^(mailer-daemon|postmaster|mail-daemon)@/i.test(mail.from);
  const report = type.includes('report-type=delivery-status') || type.includes('report-type="delivery-status"') || 'x-failed-recipients' in mail.headers;
  return report || (daemon && /deliver|undeliver|failure|returned|rejected|bounce/i.test(`${mail.subject} ${mail.text.slice(0, 1000)}`));
}

/** "Still trying" notices are not failures. */
function isDelayNotice(mail: IncomingMail): boolean {
  return /\(delay\)|delayed|warning: could not send|incomplete/i.test(mail.subject) || /^action:\s*delayed/im.test(mail.text);
}

function asksToStop(fresh: string): boolean {
  const firstLine = fresh.split('\n').find((l) => l.trim())?.trim().toLowerCase().replace(/[.!]+$/, '') ?? '';
  if (/^(please )?(stop|unsubscribe|remove me|remove|opt out)( please)?$/.test(firstLine)) return true;
  return sentences(fresh).some((s) => {
    // "If you no longer want to hear from us" and "please don't contact us for status updates" are not requests to stop
    if (CONDITION.test(s) || /\b(phone|status|updates?|reply to this|click)\b/.test(s)) return false;
    return (
      /\b(stop|quit|cease) (e-?mailing|contacting|messaging|spamming)\b/.test(s) ||
      /\bstop sending (me|us|these|this|such|any|e-?mails?)\b/.test(s) ||
      /\b(do not|don't|dont|never) (e-?mail|contact|message|write to|send) (me|us|this (address|mailbox|inbox|id)|again|any ?more|any (more|further|such))\b/.test(s) ||
      /\b(remove|delete|take) (me|us|my|our|this)\b.{0,40}\b(list|lists|mailing|database|e-?mails?|address|contacts)\b/.test(s) ||
      /\b(unsubscribe|take) (me|us|this)( off)?\b/.test(s) && /unsubscribe|off/.test(s) ||
      /\b(i|we)( really)? (do not|don't|dont|no longer) (want|wish) to (receive|be (contacted|e-?mailed))\b/.test(s)
    );
  });
}

/**
 * bounce: never delivered. auto: a machine answered. optout: a person asked us to stop. reply: anything else.
 * When in doubt it is a reply, because forwarding one extra email costs less than hiding an interview call.
 */
export function classify(mail: IncomingMail): ReplyKind {
  if (isBounce(mail)) return isDelayNotice(mail) ? 'auto' : 'bounce';

  const fresh = newText(mail.text);
  const autoHeader = (mail.headers['auto-submitted'] ?? 'no').trim().toLowerCase();
  const precedence = (mail.headers['precedence'] ?? '').trim().toLowerCase();
  if (
    autoHeader.startsWith('auto-replied') ||
    precedence === 'auto_reply' ||
    'x-autoreply' in mail.headers ||
    'x-autorespond' in mail.headers ||
    /^\s*(automatic reply|auto(matic)?[- ]?(reply|response)|autoreply|out of (the )?office|ooo)\b/i.test(mail.subject)
  ) {
    return 'auto';
  }
  // Hiring software sends real interview invitations with these headers too
  const machine = !autoHeader.startsWith('no') || ['bulk', 'junk'].includes(precedence);
  if (machine) return invites(mail, fresh) ? 'reply' : 'auto';

  if (asksToStop(fresh)) return 'optout';
  if (sentences(fresh).some((s) => RECEIVED.test(s)) && !fresh.includes('?') && !invites(mail, fresh)) return 'auto';
  return 'reply';
}
