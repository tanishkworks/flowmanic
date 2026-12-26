import type { Resend } from 'resend';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brand } from '@/config/brand';
import type { JobMatch, MatchOutcome, Reply } from '@/lib/apply/types';
import { replyDomain, replyTokens } from './address';
import { classify } from './classify';
import { clean, cleanLine, htmlToText } from './text';

const MAX_BODY = 20_000;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;
/** File types that Gmail refuses. One of these would stop the whole email from arriving. */
const BLOCKED_FILE = /\.(ade|adp|apk|appx|bat|cab|chm|cmd|com|cpl|dll|dmg|exe|hta|ins|iso|isp|jar|js|jse|lib|lnk|mde|msc|msi|msp|mst|nsh|pif|ps1|scr|sct|shb|sys|vb|vbe|vbs|vxd|wsc|wsf|wsh)$/i;
const FORWARD_HEADER = 'x-flowmanic-forward';
const EMAIL = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/;

export interface InboundDeps {
  db: SupabaseClient;
  resend: Pick<Resend, 'emails'>;
  recordOutcome: (matchId: string, outcome: MatchOutcome) => Promise<void>;
  fetchFn?: typeof fetch;
}

/** The parts of Resend's email.received event that we use. */
export interface ReceivedEvent {
  type: string;
  data?: { email_id?: string; to?: string[]; cc?: string[]; bcc?: string[]; received_for?: string[] };
}

type Match = Pick<JobMatch, 'id' | 'user_id' | 'to_email' | 'claimed_at'> & { jobs: { title: string; company: string } | null };

interface Mail {
  id: string;
  from: string;
  fromName: string;
  replyTo: string;
  subject: string;
  body: string;
  cut: boolean;
  headers: Record<string, string>;
  /** The sender's domain says this email is not from them. */
  suspicious: boolean;
  senderProven: boolean;
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const bareAddress = (value: string) => (/<([^<>]+)>\s*$/.exec(value)?.[1] ?? value).trim().toLowerCase();
const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/** Our own sending and receiving domains. Mail from them is never a reply, which is what stops loops. */
function isOurs(address: string): boolean {
  const ours = [replyDomain(), brand.domain, domainOf(bareAddress(process.env.RESEND_FROM || ''))].filter(Boolean) as string[];
  const domain = domainOf(address);
  return ours.some((d) => domain === d || domain.endsWith(`.${d}`));
}

async function readMail(emailId: string, resend: InboundDeps['resend']): Promise<Mail> {
  const { data, error } = await resend.emails.receiving.get(emailId, { html_format: 'cid' });
  if (error || !data) throw new Error(`Received email not readable: ${error?.name ?? 'empty'}`);
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(data.headers ?? {})) headers[key.toLowerCase()] = String(value).slice(0, 2000);
  const auth = (data as { authentication?: { dmarc?: string } | null }).authentication;

  const from = cleanLine(bareAddress(data.from || headers.from || ''), 320);
  const replyTo = bareAddress(data.reply_to?.[0] ?? '');
  const name = cleanLine((headers.from ?? '').replace(/<[^<>]*>\s*$/, '').replace(/"/g, ''), 120);
  const text = data.text?.trim() ? data.text : htmlToText(data.html ?? '');
  return {
    id: data.id,
    from,
    fromName: name.includes('@') || name.includes('=?') ? '' : name,
    replyTo: EMAIL.test(replyTo) && !isOurs(replyTo) ? replyTo : from,
    subject: cleanLine(data.subject, 300),
    body: clean(text, MAX_BODY).trim(),
    cut: text.length > MAX_BODY,
    headers,
    suspicious: auth?.dmarc === 'fail',
    senderProven: auth?.dmarc === 'pass',
  };
}

interface Files {
  names: string[];
  attached: { filename: string; content: Buffer }[];
  left: string[];
}

async function listFiles(emailId: string, resend: InboundDeps['resend']) {
  const { data, error } = await resend.emails.receiving.attachments.list({ emailId });
  if (error || !data) throw new Error(`Attachments not readable: ${error?.name ?? 'empty'}`);
  return data.data
    .filter((a) => !(a.content_disposition === 'inline' && a.content_type?.startsWith('image/'))) // logos in signatures
    .slice(0, 50)
    .map((a) => ({ name: cleanLine(a.filename, 120).replace(/[\\/]/g, '_') || 'file', size: a.size, url: a.download_url }));
}

async function downloadFiles(list: Awaited<ReturnType<typeof listFiles>>, fetchFn: typeof fetch): Promise<Files> {
  const files: Files = { names: list.map((f) => f.name).slice(0, 20), attached: [], left: [] };
  let total = 0;
  for (const f of list) {
    if (files.attached.length >= MAX_ATTACHMENTS || !(total + f.size <= MAX_ATTACHMENT_BYTES) || BLOCKED_FILE.test(f.name) || !f.url.startsWith('https://')) {
      files.left.push(f.name);
      continue;
    }
    const res = await fetchFn(f.url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Attachment download failed: ${res.status}`);
    const content = Buffer.from(await res.arrayBuffer());
    if (total + content.length > MAX_ATTACHMENT_BYTES) {
      files.left.push(f.name);
      continue;
    }
    total += content.length;
    files.attached.push({ filename: f.name, content });
  }
  return files;
}

function forwardText(mail: Mail, match: Match, files: Files, optout: boolean): string {
  const who = mail.fromName ? `${mail.fromName} <${mail.from}>` : mail.from;
  const job = match.jobs ? `${match.jobs.title} at ${match.jobs.company}` : 'a job you applied to';
  const lines = [`You have a reply about ${job}.`, '', `From: ${who}`, `Subject: ${mail.subject || '(no subject)'}`, ''];
  if (optout) lines.push('They asked not to be emailed again. We will not write to this address any more, and we suggest you do not either.');
  else lines.push('Press Reply to answer them directly.');
  if (mail.suspicious) {
    lines.push('', 'Be careful: we could not confirm that this email really came from the address above. Do not pay anyone or share an OTP, password or bank details.');
  }
  if (files.left.length) {
    lines.push('', `Not attached because of size or file type: ${files.left.slice(0, 20).join(', ')}. Ask the sender to share it another way.`);
  }
  lines.push('', '----------', '', mail.body || '(The email had no text.)');
  if (mail.cut) lines.push('', '(This email was very long, so the end is cut off.)');
  return clean(lines.join('\n'), MAX_BODY + 6000);
}

async function forward(row: Reply, mail: Mail, match: Match, to: string, files: Files, deps: InboundDeps): Promise<void> {
  const send = (f: Files, key: string) =>
    deps.resend.emails.send(
      {
        from: process.env.RESEND_FROM || 'Flowmanic <hello@flowmanic.tech>',
        to: [to],
        replyTo: row.kind === 'optout' ? brand.supportEmail : mail.replyTo,
        subject: cleanLine(`Reply from ${match.jobs?.company || mail.fromName || mail.from}: ${mail.subject || '(no subject)'}`, 300),
        text: forwardText(mail, match, f, row.kind === 'optout'),
        // Auto-Submitted keeps the customer's out-of-office reply from going to the recruiter
        headers: { 'Auto-Submitted': 'auto-generated', 'X-Flowmanic-Forward': '1' },
        ...(f.attached.length ? { attachments: f.attached } : {}),
      },
      { idempotencyKey: key },
    );

  let { error } = await send(files, `reply-${row.id}`);
  // A file the mail service refuses must not hold back the message itself
  if (error && files.attached.length && ['validation_error', 'invalid_attachment'].includes(error.name)) {
    const bare: Files = { ...files, attached: [], left: files.names };
    ({ error } = await send(bare, `reply-${row.id}-text`));
  }
  // This key was already used, so the email went out on an earlier try
  if (error && error.name !== 'invalid_idempotent_request') throw new Error(`Forward failed: ${error.name}`);
}

async function neverEmailAgain(db: SupabaseClient, addresses: (string | null)[], reason: string): Promise<void> {
  const rows = [...new Set(addresses.map((a) => a?.trim().toLowerCase()).filter((a): a is string => Boolean(a && EMAIL.test(a))))].map(
    (email) => ({ email, reason }),
  );
  if (rows.length) must(await db.from('do_not_email').upsert(rows, { onConflict: 'email', ignoreDuplicates: true }), 'Do not email list');
}

/**
 * Handles one verified email.received event. Safe to repeat: the row is saved once, and a retry only
 * finishes the steps that are still open. Throws when something should be tried again.
 */
export async function handleReceived(event: ReceivedEvent, deps: InboundDeps): Promise<{ saved: number; forwarded: number; ignored?: string }> {
  const { db, resend } = deps;
  const none = (ignored: string) => ({ saved: 0, forwarded: 0, ignored });
  const emailId = event.data?.email_id;
  if (event.type !== 'email.received' || !emailId || !/^[\w-]{8,64}$/.test(emailId)) return none('not a received email');

  const d = event.data ?? {};
  const tokens = replyTokens([...(d.to ?? []), ...(d.cc ?? []), ...(d.bcc ?? []), ...(d.received_for ?? [])]).slice(0, 5);
  if (!tokens.length) return none('no reply address');
  const matches = (must(
    await db.from('job_matches').select('id, user_id, to_email, claimed_at, jobs(title, company)').in('reply_token', tokens),
    'Match',
  ) ?? []) as unknown as Match[];
  if (!matches.length) return none('unknown reply address');

  const mail = await readMail(emailId, resend);
  if (!EMAIL.test(mail.from)) return none('no sender');
  if (isOurs(mail.from) || FORWARD_HEADER in mail.headers) return none('our own email');

  const kind = classify({ from: mail.from, subject: mail.subject, text: mail.body, headers: mail.headers });
  const list = await listFiles(emailId, resend);
  let files: Files | null = null;
  let saved = 0;
  let forwarded = 0;

  for (const match of matches) {
    // Nobody can answer an email that was never sent. Without this, a customer could block a company for everyone.
    if (!match.claimed_at) continue;
    const [profile, gmail] = await Promise.all([
      db.from('profiles').select('email').eq('id', match.user_id).maybeSingle(),
      db.from('gmail_connections').select('gmail_address').eq('user_id', match.user_id).maybeSingle(),
    ]);
    const customer = must(profile, 'Profile')?.email?.toLowerCase() as string | undefined;
    const gmailAddress = must(gmail, 'Gmail address')?.gmail_address?.toLowerCase() as string | undefined;
    // The customer writing on their own thread is not an answer from the company
    if (mail.from === customer || mail.from === gmailAddress) continue;

    const providerId = matches.length === 1 ? emailId : `${emailId}:${match.id}`;
    must(
      await db.from('replies').upsert(
        {
          provider_id: providerId,
          match_id: match.id,
          user_id: match.user_id,
          from_email: mail.from,
          from_name: mail.fromName || null,
          subject: mail.subject,
          body_text: mail.body,
          kind,
          attachment_names: list.map((f) => f.name).slice(0, 20),
        },
        { onConflict: 'provider_id', ignoreDuplicates: true },
      ),
      'Reply',
    );
    const row = must(await db.from('replies').select('*').eq('provider_id', providerId).single(), 'Reply') as Reply;
    saved += 1;

    if (row.kind === 'bounce') {
      await neverEmailAgain(db, [match.to_email], 'The address does not accept email');
      await deps.recordOutcome(match.id, 'bounced');
      continue;
    }
    if (row.kind === 'auto') continue;
    if (row.kind === 'optout') {
      // The address we wrote to always counts. The sender's only when their domain vouches for it.
      await neverEmailAgain(db, [match.to_email, mail.senderProven ? mail.from : null], 'Asked not to be emailed');
    }
    await deps.recordOutcome(match.id, 'replied');

    if (row.forwarded_at || !customer) continue;
    files ??= await downloadFiles(list, deps.fetchFn ?? fetch);
    await forward(row, mail, match, customer, files, deps);
    must(await db.from('replies').update({ forwarded_at: new Date().toISOString() }).eq('id', row.id), 'Forward time');
    forwarded += 1;
  }
  return { saved, forwarded };
}
