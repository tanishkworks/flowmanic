/** Shared shapes for the apply system. They mirror supabase/migrations/002_apply_system.sql. */

export type CampaignStatus = 'setup' | 'running' | 'paused' | 'stopped' | 'done';
export type MatchChannel = 'email' | 'link';
export type MatchStatus = 'found' | 'ready' | 'sending' | 'sent' | 'applied' | 'skipped' | 'failed';
export type MatchOutcome = 'none' | 'replied' | 'interview' | 'rejected' | 'bounced';
export type ReplyKind = 'reply' | 'auto' | 'bounce' | 'optout';

/** Written in `error` of a link job: who applied, or that we leave it to the customer. They never see these words. */
export const BY_TEAM = 'applied_by_team';
export const LEFT = 'left_to_customer';

export interface CampaignAnswers {
  /** When the customer allowed us to apply for them. Empty when they did not, or took it back. */
  apply_ok?: string;
  notice_period?: string;
  current_ctc?: string;
  expected_ctc?: string;
  phone?: string;
  linkedin?: string;
  portfolio?: string;
  why_me?: string;
}

export interface Campaign {
  id: string;
  user_id: string;
  fulfillment_id: string;
  status: CampaignStatus;
  stop_reason: string | null;
  roles: string[];
  locations: string[];
  remote_ok: boolean;
  experience_years: number;
  excluded_companies: string[];
  answers: CampaignAnswers;
  resume_path: string | null;
  resume_text: string | null;
  resume_approved_at: string | null;
  target: number;
  first_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Job {
  id: string;
  source: string;
  source_id: string;
  title: string;
  company: string;
  company_key: string;
  location: string;
  remote: boolean;
  min_years: number | null;
  max_years: number | null;
  description: string;
  apply_url: string | null;
  apply_email: string | null;
  email_evidence: string | null;
  posted_at: string | null;
  last_seen_at: string;
  closed: boolean;
  created_at: string;
}

export interface JobMatch {
  id: string;
  campaign_id: string;
  user_id: string;
  job_id: string;
  company_key: string;
  score: number;
  reason: string;
  channel: MatchChannel;
  status: MatchStatus;
  to_email: string | null;
  subject: string | null;
  body: string | null;
  answers: { q: string; a: string }[];
  reply_token: string;
  gmail_message_id: string | null;
  error: string | null;
  shown_on: string | null;
  claimed_at: string | null;
  sent_at: string | null;
  outcome: MatchOutcome;
  created_at: string;
  updated_at: string;
}

export interface Reply {
  id: string;
  provider_id: string;
  match_id: string;
  user_id: string;
  from_email: string;
  from_name: string | null;
  subject: string;
  body_text: string;
  kind: ReplyKind;
  attachment_names: string[];
  received_at: string;
  forwarded_at: string | null;
  read_at: string | null;
}

/** What the portal may know about a Gmail connection. Never includes the token. */
export interface GmailStatus {
  connected: boolean;
  address: string | null;
  needsReconnect: boolean;
}

export function companyKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}
