import { cleanList, yearsFromLevel } from '../apply/campaign';
import type { Campaign } from '../apply/types';
import { MAX_PER_COMPANY, ruleScore, titleKey, type PoolJob } from './match';
import { clearlyFits } from './roles';

export interface Fit {
  count: number;
  /** A few of them, best first. */
  examples: { title: string; company: string; location: string }[];
}

type Wants = Pick<Campaign, 'roles' | 'locations' | 'remote_ok' | 'experience_years' | 'excluded_companies'>;

/** What someone typed at checkout, read the same way as when their plan is made. */
export const wantsFrom = (role: unknown, places: unknown, level: unknown): Wants => ({
  roles: cleanList(role, 10),
  locations: cleanList(places, 15).filter((l) => !/^(remote|wfh|work from home|any|anywhere)$/i.test(l)),
  remote_ok: true,
  experience_years: yearsFromLevel(typeof level === 'string' ? level : ''),
  excluded_companies: [],
});

/** How many open jobs would be put on this person's lists, by the same rules and the same limit for each company. */
export function fitOf(w: Wants, pool: PoolJob[], now = new Date()): Fit {
  const seen = new Set<string>();
  const perCompany = new Map<string, number>();
  const hits = pool
    .filter((j) => j.apply_url && clearlyFits(w.roles, j.title))
    .map((j) => ({ j, s: ruleScore(w, { ...j, apply_email: null }, now) }))
    .filter((x): x is { j: PoolJob; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s)
    .filter(({ j }) => {
      const n = perCompany.get(j.company_key) ?? 0;
      if (n >= MAX_PER_COMPANY || seen.has(titleKey(j))) return false;
      seen.add(titleKey(j));
      perCompany.set(j.company_key, n + 1);
      return true;
    });
  const companies = new Set<string>();
  const examples = hits.filter(({ j }) => !companies.has(j.company_key) && companies.add(j.company_key)).slice(0, 3);
  return { count: hits.length, examples: examples.map(({ j }) => ({ title: j.title, company: j.company, location: j.location })) };
}
