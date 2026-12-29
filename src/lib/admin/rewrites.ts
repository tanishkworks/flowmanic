import { brand } from '@/config/brand';
import type { FulfillmentRow, FulfillmentStatus, IntakeData, JobPlatform, OrderRow, PlanSlug } from '@/lib/supabase/types';

/** Rules for the delivery desk. No secrets and no database here: the browser and the server both use this file. */

export const isId = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Customers write this part of an order themselves, so anything that is not plain text is dropped before it is shown. */
export const cleanIntake = (raw: unknown): IntakeData =>
  raw && typeof raw === 'object' ? (Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string')) as IntakeData) : {};

export const isRewrite = (plan: PlanSlug) => plan === 'resume_remake' || plan === 'interview_bundle';
export const includesApplying = (plan: PlanSlug) => plan === 'auto_apply_400' || plan === 'interview_bundle';

export const STATUS_TEXT: Record<FulfillmentStatus, string> = { submitted: 'New', in_review: 'Being checked', in_progress: 'In progress', completed: 'Finished' };

type Work = Pick<FulfillmentRow, 'service_type' | 'status' | 'created_at' | 'delivered_resume_path' | 'applications_completed'>;
type Paid = Pick<OrderRow, 'status' | 'paid_at'> | null | undefined;

export type Group = 'todo' | 'finished' | 'applying';

/**
 * Where a job belongs on the desk. An order that is no longer paid is never work to do.
 * Sending applications sets a finished "rewrite and jobs" plan back to in progress, so the delivered file decides there.
 */
export function groupOf(f: Work, order: Paid): Group {
  if (f.status === 'completed' || (order && order.status !== 'paid')) return 'finished';
  if (f.service_type === 'auto_apply_400') return 'applying';
  if (f.service_type === 'interview_bundle' && f.delivered_resume_path && f.applications_completed > 0) return 'finished';
  return 'todo';
}

/** A paid rewrite cannot start without the customer's resume, so its time does not run yet. */
export const needsResume = (f: Pick<FulfillmentRow, 'service_type' | 'intake_data' | 'delivered_resume_path'>, order: Paid): boolean =>
  isRewrite(f.service_type) && order?.status === 'paid' && !f.delivered_resume_path && !f.intake_data?.resume_path;

/** When the clock started, and how many hours were promised. It starts when we have both the payment and the resume. */
export const promise = (f: Pick<Work, 'service_type' | 'created_at'> & { intake_data?: IntakeData | null }, order: Paid) => ({
  from: [order?.paid_at || f.created_at, f.intake_data?.resume_received_at].filter((x): x is string => !!x && !Number.isNaN(Date.parse(x))).sort((a, b) => Date.parse(b) - Date.parse(a))[0],
  // Free checks made by hand were promised within a day
  hours: f.service_type === 'free_audit' ? 24 : brand.remakeTurnaroundHours,
});

/* ---------- files ---------- */

export type UploadKind = 'resume' | 'docx' | 'report';
export type FileKind = UploadKind | 'original';

const MB = 1024 * 1024;
export const UPLOADS = {
  resume: { ext: 'pdf', column: 'delivered_resume_path', name: 'Resume, PDF' },
  docx: { ext: 'docx', column: 'delivered_docx_path', name: 'Resume, Word' },
  report: { ext: 'pdf', column: 'audit_pdf_path', name: 'Check report, PDF' },
} as const;
export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

export const isUploadKind = (v: unknown): v is UploadKind => typeof v === 'string' && Object.hasOwn(UPLOADS, v);

/** What is wrong with a file, or null. `head` is its first bytes, which show the real type whatever the name says. */
export function fileProblem(kind: UploadKind, file: { name: string; size: number }, head: Uint8Array): string | null {
  const { ext } = UPLOADS[kind];
  const label = ext === 'pdf' ? 'PDF' : 'Word';
  if (!file.name.toLowerCase().endsWith(`.${ext}`)) return `This has to be a ${label} file. Its name must end in .${ext}. Nothing was uploaded.`;
  if (!file.size) return 'This file is empty. Nothing was uploaded.';
  if (file.size > 5 * MB) return `This file is ${(file.size / MB).toFixed(1)} MB. The limit is 5 MB. Save a smaller copy and choose that one.`;
  const start = String.fromCharCode(...head.slice(0, 1024));
  if (ext === 'pdf' ? !start.includes('%PDF') : !start.startsWith('PK')) return `This file is named .${ext}, but it is not a ${label} file inside. Export it again and choose the new one.`;
  return null;
}

export function uploadPath(userId: string, kind: UploadKind, fileName: string, now = Date.now()): string {
  const { ext } = UPLOADS[kind];
  const stem = fileName.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80) || 'file';
  return `${userId}/deliverables/${kind}_${now}_${stem}.${ext}`;
}

/** A finished file may only be recorded when it lies in that customer's own deliverables folder. */
export function isDeliverable(userId: string, kind: UploadKind, path: unknown): path is string {
  if (typeof path !== 'string' || !userId) return false;
  const [owner, folder, file, ...rest] = path.split('/');
  return (
    owner === userId && folder === 'deliverables' && !rest.length && new RegExp(`^${kind}_\\d{10,16}_[a-zA-Z0-9_-]{1,80}\\.${UPLOADS[kind].ext}$`).test(file || '')
  );
}

/** Part of the path comes from the customer, so a link is only made for a file in their own folder. */
export function isCustomerFile(userId: string, path: unknown): path is string {
  if (typeof path !== 'string' || !userId || path.includes('..')) return false;
  const [owner, folder, file, ...rest] = path.split('/');
  return owner === userId && (folder === 'uploads' || folder === 'deliverables') && !rest.length && /^[^\\%?#]{1,300}\.(pdf|docx?)$/i.test(file || '');
}

type FilePaths = Pick<FulfillmentRow, 'user_id' | 'intake_data' | 'delivered_resume_path' | 'delivered_docx_path' | 'audit_pdf_path'>;

/** The stored path of one file of a job, or null when there is none that may be opened. */
export function pathOf(f: FilePaths, kind: FileKind, profileResume?: string | null): string | null {
  const tries = kind === 'original' ? [f.intake_data?.resume_path, profileResume] : [f[UPLOADS[kind].column]];
  return tries.find((p) => isCustomerFile(f.user_id, p)) ?? null;
}

/* ---------- values typed by the owner. Each returns the clean value or a problem to show. ---------- */

type Checked<T> = { value: T; problem?: undefined } | { problem: string; value?: undefined };

export const MAX_FLAWS = 10;

export function checkNotes(raw: unknown): Checked<{ flaws: string[]; rewritten_bullet: string }> {
  const n = (raw && typeof raw === 'object' ? raw : {}) as { flaws?: unknown; rewritten_bullet?: unknown };
  if (!Array.isArray(n.flaws) || n.flaws.some((x) => typeof x !== 'string') || typeof n.rewritten_bullet !== 'string') return { problem: 'The notes did not arrive in full. Reload the page and try again.' };
  const flaws = (n.flaws as string[]).map((x) => x.trim()).filter(Boolean);
  const rewritten_bullet = n.rewritten_bullet.trim();
  if (flaws.length > MAX_FLAWS) return { problem: `Write at most ${MAX_FLAWS} problems.` };
  if (flaws.some((x) => x.length > 300)) return { problem: 'Each problem can have up to 300 letters. Make the long one shorter.' };
  if (rewritten_bullet.length > 500) return { problem: 'The rewritten line can have up to 500 letters. Make it shorter.' };
  return { value: { flaws, rewritten_bullet } };
}

/** The most letters LinkedIn takes in each place. */
export const LINKEDIN = { headline: 220, about: 2600 } as const;

export function checkLinkedIn(raw: unknown): Checked<{ linkedin_headline: string; linkedin_about: string }> {
  const n = (raw && typeof raw === 'object' ? raw : {}) as { headline?: unknown; about?: unknown };
  if (typeof n.headline !== 'string' || typeof n.about !== 'string') return { problem: 'The LinkedIn text did not arrive in full. Reload the page and try again.' };
  const linkedin_headline = n.headline.trim();
  const linkedin_about = n.about.trim();
  if (linkedin_headline.length > LINKEDIN.headline) return { problem: `LinkedIn takes up to ${LINKEDIN.headline} letters in the headline. Make it shorter.` };
  if (linkedin_about.length > LINKEDIN.about) return { problem: `LinkedIn takes up to ${LINKEDIN.about} letters in About. Make it shorter.` };
  return { value: { linkedin_headline, linkedin_about } };
}

/** The plan with LinkedIn is finished only when both texts are written. */
export const needsLinkedIn = (f: Pick<FulfillmentRow, 'service_type' | 'audit_notes'>): boolean =>
  f.service_type === 'interview_bundle' && !(f.audit_notes?.linkedin_headline && f.audit_notes.linkedin_about);

export function checkSheetLink(raw: unknown): Checked<string | null> {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return { value: null };
  const url = URL.canParse(s) ? new URL(s) : null;
  if (!url || url.origin !== 'https://docs.google.com' || url.username || s.length > 500) return { problem: 'Paste the full link of the Google Sheet. It starts with https://docs.google.com/' };
  return { value: url.href };
}

export function checkCount(raw: unknown): Checked<number> {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 10_000 ? { value: raw } : { problem: 'Write the number of applications as a whole number, like 25.' };
}

export interface ApplicationLine {
  company_name: string;
  job_title: string;
  platform: JobPlatform;
  job_url: string | null;
}
const PLATFORMS: JobPlatform[] = ['Email', 'LinkedIn', 'Naukri', 'Wellfound', 'Other'];

/** One application per line: Company, Role, Email or job site, Link. One bad line stops them all, so nothing is half saved. */
export function parseApplications(raw: unknown): Checked<ApplicationLine[]> {
  const out: ApplicationLine[] = [];
  const lines = (typeof raw === 'string' ? raw : '').split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const [company = '', title = '', site = '', ...link] = line.split(',').map((c) => c.trim());
    const url = link.join(',');
    const bad = (why: string) => ({ problem: `Line ${i + 1}: ${why} Nothing was added.` });
    if (!company || !title) return bad('write a company and a role, with a comma between them.');
    if (company.length > 200 || title.length > 200) return bad('the company or role is too long.');
    if (url && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) && url.length <= 1000)) return bad('the link has to start with https://');
    const platform = site ? PLATFORMS.find((p) => p.toLowerCase() === site.toLowerCase()) : 'Email';
    out.push({ company_name: company, job_title: title, platform: platform ?? 'Other', job_url: url || null });
  }
  if (!out.length) return { problem: 'Write at least one line first.' };
  if (out.length > 200) return { problem: 'Add at most 200 lines at a time.' };
  return { value: out };
}
