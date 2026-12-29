import { JOBS_PLAN } from '../../config/brand';
import type { Campaign, JobMatch } from '../apply/types';
import { EMAIL_GAP_DAYS, istDate, MAX_PER_COMPANY, MAX_PER_COMPANY_DAY, ruleScore, titleKey, type PoolJob } from './match';

export const EMAIL_BUFFER = 60;
export const LINKS_PER_DAY = 40;
/** When the rules choose alone. */
export const LINKS_PER_DAY_ALONE = JOBS_PLAN.perDay;

export type SeenMatch = Pick<JobMatch, 'id' | 'job_id' | 'company_key' | 'channel' | 'status' | 'to_email' | 'shown_on' | 'created_at' | 'sent_at'>;

/** What a campaign already has, and what may still be added. Pure, so every limit can be tested. */
export class Plan {
  readonly today: string;
  used = 0;
  private emailsWaiting = 0;
  private linksToday = 0;
  private jobs = new Set<string>();
  private titles = new Set<string>();
  private addresses = new Set<string>();
  private emailed = new Map<string, number>();
  private perCompany = new Map<string, number>();
  private perCompanyToday = new Map<string, number>();

  constructor(private c: Campaign, matches: SeenMatch[], pool: PoolJob[], private blocked: Set<string>, private now: Date, private perDay = LINKS_PER_DAY) {
    this.today = istDate(now);
    const byId = new Map(pool.map((j) => [j.id, j]));
    for (const m of matches) {
      const job = byId.get(m.job_id);
      this.jobs.add(m.job_id);
      if (job) this.titles.add(titleKey(job));
      this.count(m);
    }
  }

  private count(m: Pick<SeenMatch, 'channel' | 'status' | 'to_email' | 'shown_on' | 'company_key' | 'created_at' | 'sent_at'>): void {
    // A link that was put on a daily list was delivered, also when the customer skipped it later
    const live = m.channel === 'link' ? m.shown_on !== null || m.status === 'found' : m.status !== 'skipped' && m.status !== 'failed';
    if (m.channel === 'email' && m.status !== 'skipped') {
      if (m.to_email) this.addresses.add(m.to_email.toLowerCase());
      this.emailed.set(m.company_key, Math.max(this.emailed.get(m.company_key) ?? 0, Date.parse(m.sent_at ?? m.created_at)));
    }
    if (!live) return;
    this.used++;
    this.perCompany.set(m.company_key, (this.perCompany.get(m.company_key) ?? 0) + 1);
    if (m.channel === 'email' && (m.status === 'found' || m.status === 'ready')) this.emailsWaiting++;
    if (m.channel === 'link' && (m.shown_on === this.today || m.status === 'found')) {
      this.linksToday++;
      this.perCompanyToday.set(m.company_key, (this.perCompanyToday.get(m.company_key) ?? 0) + 1);
    }
  }

  get room(): number {
    return Math.max(0, this.c.target - this.used);
  }
  get needEmails(): number {
    return Math.min(this.room, Math.max(0, EMAIL_BUFFER - this.emailsWaiting));
  }
  get needLinks(): number {
    return Math.min(this.room, Math.max(0, this.perDay - this.linksToday));
  }

  /** How this job may be delivered right now, or null. */
  channelFor(job: PoolJob): 'email' | 'link' | null {
    if (!this.room || this.jobs.has(job.id) || this.titles.has(titleKey(job))) return null;
    if ((this.perCompany.get(job.company_key) ?? 0) >= MAX_PER_COMPANY) return null;
    const address = job.apply_email?.toLowerCase();
    if (address && this.needEmails > 0 && !this.blocked.has(address) && !this.addresses.has(address)) {
      const last = this.emailed.get(job.company_key);
      if (last === undefined || this.now.getTime() - last >= EMAIL_GAP_DAYS * 86_400_000) return 'email';
    }
    if (job.apply_url && this.needLinks > 0 && (this.perCompanyToday.get(job.company_key) ?? 0) < MAX_PER_COMPANY_DAY) return 'link';
    return null;
  }

  /** Jobs worth asking the AI about, best first. */
  shortlist(pool: PoolJob[], limit: number): PoolJob[] {
    const seen = new Set<string>();
    const perCompany = new Map<string, number>();
    const ranked = pool
      .filter((j) => this.channelFor(j) !== null)
      .map((j) => ({ j, s: ruleScore(this.c, j, this.now) }))
      .filter((x): x is { j: PoolJob; s: number } => x.s !== null)
      .sort((a, b) => b.s - a.s || (b.j.posted_at ?? '').localeCompare(a.j.posted_at ?? ''));
    const out: PoolJob[] = [];
    for (const { j } of ranked) {
      const n = perCompany.get(j.company_key) ?? 0;
      if (out.length >= limit) break;
      if (seen.has(titleKey(j)) || n >= MAX_PER_COMPANY_DAY * 2) continue;
      seen.add(titleKey(j));
      perCompany.set(j.company_key, n + 1);
      out.push(j);
    }
    return out;
  }

  /** Remembers a job that was just added. */
  add(job: PoolJob, channel: 'email' | 'link'): void {
    this.skip(job);
    this.count({ channel, status: 'found', to_email: channel === 'email' ? job.apply_email : null, shown_on: null, company_key: job.company_key, created_at: this.now.toISOString(), sent_at: null });
  }
  skip(job: PoolJob): void {
    this.jobs.add(job.id);
    this.titles.add(titleKey(job));
  }
}
