export type UserRole = 'user' | 'admin';
export type PlanSlug = 'free_audit' | 'resume_remake' | 'auto_apply_400' | 'interview_bundle';
export type OrderStatus = 'created' | 'pending_verification' | 'paid' | 'failed' | 'refunded';
export type FulfillmentStatus = 'submitted' | 'in_review' | 'in_progress' | 'completed';
export type JobPlatform = 'Email' | 'LinkedIn' | 'Naukri' | 'Wellfound' | 'Other';
export type JobAppStatus = 'applied' | 'viewed' | 'interview' | 'rejected';

export interface ProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  whatsapp_number: string | null;
  role: UserRole;
  target_roles: string[];
  experience_level: string | null;
  preferred_locations: string[];
  expected_ctc: string | null;
  linkedin_url: string | null;
  naukri_profile_url: string | null;
  current_resume_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanRow {
  slug: PlanSlug;
  name: string;
  price_inr: number;
  original_price_inr: number | null;
  features: string[];
  checkout_url: string | null;
  is_active: boolean;
  weekly_slot_limit: number | null;
  created_at: string;
}

export interface IntakeData {
  full_name?: string;
  email?: string;
  whatsapp_number?: string;
  target_role?: string;
  experience_level?: string;
  preferred_locations?: string;
  expected_ctc?: string;
  linkedin_url?: string;
  naukri_profile_url?: string;
  notes?: string;
  resume_path?: string | null;
  /** Set by the server when the resume came after the order. */
  resume_received_at?: string;
  /** Set by the server: when the team last heard about a new resume. */
  resume_told_at?: string;
  /** Set by the server: how often a payment reference was sent. */
  reference_tries?: string;
  /** Set by the server: when the newest payment reference was sent. The time to check it runs from here. */
  reference_sent_at?: string;
}

export interface OrderRow {
  id: string;
  user_id: string;
  plan_slug: PlanSlug;
  amount_inr: number;
  currency: string;
  coupon_code: string | null;
  payment_provider: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  payment_reference: string | null;
  payment_proof_path: string | null;
  raw_webhook_payload: Record<string, unknown> | null;
  intake_data: IntakeData;
  status: OrderStatus;
  created_at: string;
  paid_at: string | null;
}

export interface AuditNotes {
  summary?: string;
  flaws?: string[];
  rewritten_bullet?: string;
  linkedin_headline?: string;
  linkedin_about?: string;
}

export interface FulfillmentRow {
  id: string;
  user_id: string;
  order_id: string | null;
  service_type: PlanSlug;
  intake_data: IntakeData;
  status: FulfillmentStatus;
  ats_score_before: number | null;
  ats_score_after: number | null;
  audit_notes: AuditNotes | null;
  audit_pdf_path: string | null;
  delivered_resume_path: string | null;
  delivered_docx_path: string | null;
  applications_target: number;
  applications_completed: number;
  live_tracker_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobApplicationRow {
  id: string;
  fulfillment_id: string;
  user_id: string;
  company_name: string;
  job_title: string;
  platform: JobPlatform;
  job_url: string | null;
  status: JobAppStatus;
  applied_at: string;
}
