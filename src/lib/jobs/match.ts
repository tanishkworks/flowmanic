import { companyKey, type Campaign, type Job } from '../apply/types';
import { placeFits } from './places';
import { bestRole } from './roles';

/** What the rules need to know about a job. Never the description, so the whole list fits in memory. */
export type PoolJob = Pick<Job, 'id' | 'source' | 'title' | 'company' | 'company_key' | 'location' | 'remote' | 'min_years' | 'max_years' | 'apply_url' | 'apply_email' | 'posted_at' | 'created_at'>;
export type Wants = Pick<Campaign, 'roles' | 'locations' | 'remote_ok' | 'experience_years' | 'excluded_companies'>;

export const MIN_ROLE = 0.6;
/** Keeps one big employer from filling the list. */
export const MAX_PER_COMPANY = 25;
export const MAX_PER_COMPANY_DAY = 5;
/** The same employer is emailed at most once in this many days */
export const EMAIL_GAP_DAYS = 14;

/**
 * A person with y years fits a job that asks for up to half a year more, and for at least a third of what they have,
 * so someone with nine years is not shown a job for one. A job that names no years passes.
 */
export function yearsFit(job: Pick<Job, 'min_years' | 'max_years'>, y: number): boolean {
  if (job.min_years !== null && (job.min_years > y + 0.5 || (y >= 3 && job.min_years < y / 3))) return false;
  return job.max_years === null || y <= job.max_years + 1;
}

/** Why a job is on the list, from the same facts the rules used. */
export function ruleReason(w: Wants, job: PoolJob): string {
  const role = w.roles.reduce((a, b) => (bestRole([b], job.title) > bestRole([a], job.title) ? b : a));
  const place = placeFits(job.location, job.remote, w.locations, w.remote_ok);
  const where = place === 'remote' ? 'Remote' : place === 'city' ? 'In a city you chose' : 'Somewhere in India';
  const { min_years: min, max_years: max } = job;
  const years = min === null ? 'The post does not clearly say how many years it wants, so check that first' : max !== null && max > min ? `Asks for ${min} to ${max} years` : min ? `Asks for ${min} or more years` : 'Open to freshers';
  return `Close to ${role}. ${where}. ${years}.`;
}

/** 0 to 100, or null when a rule says no. Decides only who gets looked at by the AI, and in which order. */
export function ruleScore(w: Wants, job: PoolJob, now = new Date()): number | null {
  if (!w.roles.length || (!job.apply_email && !job.apply_url)) return null;
  if (isExcluded(w.excluded_companies, job)) return null;
  if (!yearsFit(job, w.experience_years)) return null;
  const place = placeFits(job.location, job.remote, w.locations, w.remote_ok);
  if (!place) return null;
  const role = bestRole(w.roles, job.title);
  if (role < MIN_ROLE) return null;
  const ageDays = job.posted_at ? (now.getTime() - Date.parse(job.posted_at)) / 86_400_000 : 30;
  return Math.round(role * 60 + (place === 'city' ? 15 : 10) + (job.min_years !== null ? 10 : 0) + (ageDays < 14 ? 8 : ageDays < 45 ? 4 : 0) + (job.apply_email ? 7 : 0));
}

export function isExcluded(excluded: string[], job: Pick<Job, 'company' | 'company_key'>): boolean {
  return excluded.some((e) => {
    const k = companyKey(e);
    if (!k) return false;
    // "Paytm" also covers "Paytm Payments", but "Ola" must not cover "Olark"
    return k === job.company_key || job.company.toLowerCase().startsWith(`${e.trim().toLowerCase()} `);
  });
}

/** One key for the same job posted several times by one company ("KAM - Chennai", "KAM - Trichy" stay apart). */
export const titleKey = (job: Pick<Job, 'company_key' | 'title' | 'location'>): string => `${job.company_key}|${job.title.toLowerCase().replace(/[^a-z0-9]/g, '')}|${job.location.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

/** Today's date in India, as stored in shown_on. */
export const istDate = (now: Date): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
