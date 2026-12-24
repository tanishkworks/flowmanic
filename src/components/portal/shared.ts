import type { Campaign, GmailStatus, JobMatch, MatchChannel, MatchOutcome, MatchStatus, Reply } from '@/lib/apply/types';

/** Shapes and small pure helpers used by both the server and the browser side of the portal. */

export type MissingStep = 'preferences' | 'resume';
/** The resume text stays on the server: the page never needs it. */
export type PortalCampaign = Omit<Campaign, 'resume_text'>;

export interface PortalJob {
  title: string;
  company: string;
  location: string;
  remote: boolean;
  apply_url: string | null;
  source: string;
}

/** Adzuna asks for its name and a link wherever one of its jobs is shown. */
export const isAdzuna = (source: string) => /^adzuna(:|$)/.test(source);

export interface PortalApplication {
  id: string;
  channel: MatchChannel | 'log';
  status: MatchStatus;
  outcome: MatchOutcome;
  /** How it was sent, in words. */
  via: string;
  date: string | null;
  company: string;
  title: string;
  location: string;
  url: string | null;
  source: string;
}

export interface PortalLink {
  id: string;
  shown_on: string | null;
  reason: string;
  answers: JobMatch['answers'];
  job: PortalJob;
}

export interface PortalEmail {
  id: string;
  to_email: string | null;
  subject: string | null;
  body: string | null;
  reason: string;
  job: PortalJob;
}

export type PortalReply = Pick<
  Reply,
  'id' | 'match_id' | 'from_email' | 'from_name' | 'subject' | 'body_text' | 'kind' | 'attachment_names' | 'received_at' | 'read_at'
>;

export interface PortalData {
  campaign: PortalCampaign;
  campaigns: { id: string; created_at: string; status: Campaign['status'] }[];
  gmail: GmailStatus;
  gmailOpen: boolean;
  missing: MissingStep[];
  isBundle: boolean;
  deliveredPath: string | null;
  limit: number;
  sentToday: number;
  emailsWaiting: number;
  applications: PortalApplication[];
  links: PortalLink[];
  upcoming: PortalEmail[];
  replies: PortalReply[];
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** Midnight in India, as a UTC date. Matches claim_next_email in the database. */
export function istDayStart(now = new Date()): Date {
  const offset = 330 * 60_000;
  const day = 86_400_000;
  return new Date(Math.floor((now.getTime() + offset) / day) * day - offset);
}

/** Only https links from a job post may be opened from the portal. */
export function safeHttps(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** The file name the customer gave, without the time stamp we add on upload. */
export function resumeName(path: string): string {
  return (path.split('/').pop() || '').replace(/^(?:resume_)?\d{10,}_/, '');
}

export function statusLabel(a: Pick<PortalApplication, 'status' | 'outcome' | 'channel'>): { text: string; tone: string } {
  if (a.outcome === 'interview') return { text: 'Interview', tone: 'is-blue' };
  if (a.outcome === 'replied') return { text: 'Replied', tone: 'is-warn' };
  if (a.outcome === 'rejected') return { text: 'Not selected', tone: '' };
  if (a.outcome === 'bounced') return { text: 'Email came back', tone: 'is-err' };
  if (a.status === 'failed') return { text: 'Not sent', tone: 'is-err' };
  if (a.status === 'sending') return { text: 'Sending', tone: 'is-soft' };
  if (a.status === 'applied') return { text: 'You applied', tone: 'is-soft' };
  return { text: 'Sent', tone: 'is-soft' };
}

export async function post<T = { ok: boolean }>(url: string, body: unknown = {}): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: data?.error || 'That did not work. Please try again.' };
    return { data: data as T, error: null };
  } catch {
    return { data: null, error: 'No connection. Check your internet and try again.' };
  }
}
