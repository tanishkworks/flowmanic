import { companyKey } from '../apply/types';
import { extractApplyEmail } from './email';
import { isIndianPlace, isWorldwideRemote } from './places';
import { clip, htmlToText, safeUrl, tidy } from './text';
import { parseYears } from './years';

/**
 * Public job feeds. Each adapter reads the endpoint the hiring platform documents for showing a company's
 * published jobs. Nothing here logs in, scrapes a page or sends an application.
 */
export type Ats = 'greenhouse' | 'lever' | 'levereu' | 'ashby' | 'smartrecruiters' | 'workable' | 'recruitee' | 'adzuna';

export interface Board {
  ats: Ats;
  slug: string;
  /** Company name to show. Empty when the feed gives it. */
  name: string;
}

export interface JobRow {
  source: string;
  source_id: string;
  title: string;
  company: string;
  company_key: string;
  location: string;
  remote: boolean;
  min_years: number | null;
  max_years: number | null;
  /** Missing when the list has no text and the detail still has to be read (SmartRecruiters). */
  description?: string;
  apply_url: string | null;
  apply_email?: string | null;
  email_evidence?: string | null;
  posted_at: string | null;
}

export interface FetchResult {
  jobs: JobRow[];
  /** true when this was the company's whole list, so a job that is missing from it is really gone. */
  complete: boolean;
}

export type Fetch = typeof fetch;
export const USER_AGENT = 'JobFeedReader/1.0';
const MAX_BYTES = 40_000_000;
const MAX_DESCRIPTION = 8000;
/** Jobs that ask for more years than this are not stored. */
export const MAX_MIN_YEARS = 15;

export class FeedError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

export async function getJson(f: Fetch, url: string, timeoutMs = 20_000): Promise<unknown> {
  const res = await f(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new FeedError(`HTTP ${res.status}`, res.status);
  if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) throw new FeedError('Feed too large');
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new FeedError('Feed too large');
  try {
    return JSON.parse(text);
  } catch {
    throw new FeedError('Feed is not JSON');
  }
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
/** A list that is not a list means the feed changed or failed. Never treat that as "no jobs". */
function list(v: unknown, what: string): Obj[] {
  if (!Array.isArray(v)) throw new FeedError(`Unexpected answer: no ${what}`);
  return v.map(obj);
}
const iso = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(typeof v === 'number' ? v : str(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export interface RawJob {
  id: string;
  title: string;
  company: string;
  /** Every place the job is offered in, one string each */
  places: string[];
  remote: boolean;
  /** Plain text. undefined = not in the list, has to be read separately */
  text?: string;
  url: string;
  posted: string | null;
  years?: { min: number | null; max: number | null };
  /** false when the source's terms do not allow contacting the employer from its data */
  allowEmail?: boolean;
}

/** One raw job to a table row. null = not for India, too senior, or unusable. */
export function toRow(source: string, r: RawJob): JobRow | null {
  const title = clip(tidy(htmlToText(r.title)).replace(/\n/g, ' '), 200);
  const company = clip(tidy(r.company), 120);
  const url = safeUrl(r.url);
  if (!r.id || !title || !companyKey(company) || !url) return null;

  // Sign-up lists for "future openings" are not jobs
  if (/\btalent (?:community|pool|network)\b|\bfuture (?:opportunit|opening|role)|\bgeneral application\b|\bexpression of interest\b|^connect with us\b/i.test(title)) return null;

  const places = [...new Set(r.places.map((p) => tidy(p).replace(/\n/g, ' ')).filter(Boolean))];
  const indian = places.filter(isIndianPlace);
  const worldwide = places.filter(isWorldwideRemote);
  if (!indian.length && !worldwide.length) return null;
  const kept = indian.length ? indian : worldwide;
  // "Multiple locations, India, Bengaluru": drop the bare country when a city is known
  const cities = kept.filter((p) => !/^india$/i.test(p));
  const remote = r.remote || kept.some((p) => /\bremote\b|work from home/i.test(p)) || /\((?:[^)]*\b)?remote\b|\bremote\)|^remote\b|- remote\b/i.test(title);

  const base = { source, source_id: r.id, title, company, company_key: companyKey(company), location: clip((cities.length ? cities : kept).join('; '), 300), remote, apply_url: url, posted_at: r.posted };
  if (r.text === undefined) {
    const y = r.years ?? parseYears(title, '');
    return y.min !== null && y.min > MAX_MIN_YEARS ? null : { ...base, min_years: y.min, max_years: y.max };
  }
  return withText(base, title, r.text, r.allowEmail !== false);
}

function withText<T extends object>(base: T, title: string, text: string, allowEmail: boolean): (T & Required<Pick<JobRow, 'description'>> & Pick<JobRow, 'min_years' | 'max_years' | 'apply_email' | 'email_evidence'>) | null {
  const y = parseYears(title, text);
  if (y.min !== null && y.min > MAX_MIN_YEARS) return null;
  const mail = allowEmail ? extractApplyEmail(text) : null;
  return { ...base, min_years: y.min, max_years: y.max, description: clip(text, MAX_DESCRIPTION) || title, apply_email: mail?.email ?? null, email_evidence: mail?.evidence ?? null };
}

const rows = (source: string, raw: RawJob[]): JobRow[] => {
  const byId = new Map<string, JobRow>();
  for (const r of raw) {
    const row = toRow(source, r);
    if (row) byId.set(row.source_id, row);
  }
  return [...byId.values()];
};

export const boardKey = (b: Pick<Board, 'ats' | 'slug'>): string => `${b.ats}:${b.slug}`;

/** Text the India check can read for boards that only put the country in a separate field. */
const withCountry = (place: string, code: unknown) => (/^(?:in|ind|india)$/i.test(str(code)) && !/\bindia\b/i.test(place) ? `${place}${place ? ', ' : ''}India` : place);

type Adapter = (b: Board, f: Fetch) => Promise<FetchResult>;

/** https://developers.greenhouse.io/job-board.html (no login needed for reading) */
const greenhouse: Adapter = async (b, f) => {
  const d = obj(await getJson(f, `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b.slug)}/jobs?content=true`));
  const raw = list(d.jobs, 'jobs').map((j): RawJob => {
    const loc = str(obj(j.location).name);
    // Office names help when the location says "Multiple", but not when it names another country
    const offices = isIndianPlace(loc) || (loc && !/multiple|various|flexible/i.test(loc)) ? [] : (Array.isArray(j.offices) ? j.offices : []).map((o) => str(obj(o).location) || str(obj(o).name));
    return { id: str(j.id), title: str(j.title), company: b.name || str(j.company_name) || b.slug, places: [...loc.split(/[;|]|\s\/\s|\bor\b/), ...offices], remote: false, text: htmlToText(str(j.content)), url: str(j.absolute_url), posted: iso(j.first_published || j.updated_at) };
  });
  return { jobs: rows(boardKey(b), raw), complete: true };
};

/** https://github.com/lever/postings-api */
const lever: Adapter = async (b, f) => {
  const host = b.ats === 'levereu' ? 'api.eu.lever.co' : 'api.lever.co';
  const raw = list(await getJson(f, `https://${host}/v0/postings/${encodeURIComponent(b.slug)}?mode=json`), 'postings').map((j): RawJob => {
    const c = obj(j.categories);
    const all = Array.isArray(c.allLocations) ? c.allLocations.map(str) : [];
    const places = all.length ? all : [str(c.location)];
    const lists = (Array.isArray(j.lists) ? j.lists : []).map(obj).map((l) => `${str(l.text)}\n${htmlToText(str(l.content))}`);
    return {
      id: str(j.id), title: str(j.text), company: b.name || b.slug, places: places.length === 1 ? [withCountry(places[0], j.country)] : places,
      remote: j.workplaceType === 'remote', text: tidy([str(j.descriptionPlain), ...lists, str(j.additionalPlain)].join('\n\n')), url: str(j.hostedUrl), posted: iso(j.createdAt),
    };
  });
  return { jobs: rows(boardKey(b), raw), complete: true };
};

/** https://developers.ashbyhq.com/docs/public-job-posting-api */
const ashby: Adapter = async (b, f) => {
  const d = obj(await getJson(f, `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.slug)}`));
  const raw = list(d.jobs, 'jobs').filter((j) => j.isListed !== false).map((j): RawJob => {
    const country = (a: unknown) => str(obj(obj(a).postalAddress).addressCountry);
    const second = (Array.isArray(j.secondaryLocations) ? j.secondaryLocations : []).map(obj);
    return {
      id: str(j.id), title: str(j.title), company: b.name || b.slug, places: [withCountry(str(j.location), country(j.address)), ...second.map((s) => withCountry(str(s.location), country(s.address)))],
      remote: j.isRemote === true && j.workplaceType !== 'Hybrid' && j.workplaceType !== 'OnSite', text: tidy(str(j.descriptionPlain)) || htmlToText(str(j.descriptionHtml)), url: str(j.jobUrl), posted: iso(j.publishedAt),
    };
  });
  return { jobs: rows(boardKey(b), raw), complete: true };
};

/** https://developers.smartrecruiters.com/docs/endpoints. Public postings need no key. The list has no text. */
const smartrecruiters: Adapter = async (b, f) => {
  const raw: RawJob[] = [];
  let total = Infinity;
  for (let offset = 0; offset < total && offset < 2000; offset += 100) {
    const d = obj(await getJson(f, `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.slug)}/postings?country=in&limit=100&offset=${offset}`));
    total = Number(d.totalFound);
    const page = list(d.content, 'content');
    if (!Number.isFinite(total)) throw new FeedError('Unexpected answer: no total');
    for (const j of page) {
      const loc = obj(j.location);
      const level = str(obj(j.experienceLevel).id);
      const title = str(j.name);
      const fromTitle = parseYears(title, '');
      const years = fromTitle.min !== null ? fromTitle : level === 'internship' ? { min: 0, max: 1 } : level === 'entry_level' ? { min: 0, max: null } : level === 'director' || level === 'executive' ? { min: 10, max: null } : fromTitle;
      raw.push({ id: str(j.id), title, company: b.name || str(obj(j.company).name) || b.slug, places: [withCountry(str(loc.fullLocation) || str(loc.city), loc.country)], remote: loc.remote === true, url: `https://jobs.smartrecruiters.com/${encodeURIComponent(b.slug)}/${encodeURIComponent(str(j.id))}`, posted: iso(j.releasedDate), years });
    }
    if (!page.length) break;
  }
  return { jobs: rows(boardKey(b), raw), complete: total <= 2000 };
};

/** Text of one SmartRecruiters job. 'gone' when the job no longer exists, 'skip' when it asks for too much experience. */
export async function smartRecruitersDetail(source: string, id: string, title: string, f: Fetch): Promise<Partial<JobRow> | 'gone' | 'skip'> {
  let d: Obj;
  try {
    d = obj(await getJson(f, `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(source.split(':')[1])}/postings/${encodeURIComponent(id)}`, 10_000));
  } catch (e) {
    if (e instanceof FeedError && (e.status === 404 || e.status === 410)) return 'gone';
    throw e;
  }
  if (d.active === false) return 'gone';
  const s = obj(obj(d.jobAd).sections);
  const text = ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription'].map((k) => htmlToText(str(obj(s[k]).text))).filter(Boolean).join('\n\n');
  const row = withText({}, title, text, true);
  if (!row) return 'skip';
  const level = str(obj(d.experienceLevel).id);
  if (row.min_years === null && (level === 'internship' || level === 'entry_level')) row.min_years = 0;
  const url = safeUrl(d.postingUrl);
  return url ? { ...row, apply_url: url } : row;
}

/** https://help.workable.com/hc/en-us/articles/115012771647. Slows callers down quickly, so no built-in boards use it. */
const workable: Adapter = async (b, f) => {
  const d = obj(await getJson(f, `https://www.workable.com/api/accounts/${encodeURIComponent(b.slug)}?details=true`));
  const raw = list(d.jobs, 'jobs').map((j): RawJob => {
    const locs = (Array.isArray(j.locations) ? j.locations : []).map(obj).map((l) => [l.city, l.region, l.country].map(str).filter(Boolean).join(', '));
    return { id: str(j.shortcode), title: str(j.title), company: b.name || str(d.name) || b.slug, places: locs.length ? locs : [[j.city, j.state, j.country].map(str).filter(Boolean).join(', ')], remote: j.telecommuting === true, text: htmlToText(str(j.description)), url: str(j.url), posted: iso(j.published_on || j.created_at) };
  });
  return { jobs: rows(boardKey(b), raw), complete: true };
};

/** https://docs.recruitee.com/reference/offers */
const recruitee: Adapter = async (b, f) => {
  if (!/^[a-z0-9-]+$/i.test(b.slug)) throw new FeedError('Bad board name');
  const d = obj(await getJson(f, `https://${b.slug}.recruitee.com/api/offers/`));
  const raw = list(d.offers, 'offers').map((j): RawJob => ({
    id: str(j.id), title: str(j.title), company: b.name || str(j.company_name) || b.slug, places: [withCountry(str(j.location), j.country_code)], remote: j.remote === true, text: `${htmlToText(str(j.description))}\n\n${htmlToText(str(j.requirements))}`, url: str(j.careers_url), posted: iso(str(j.published_at).replace(' UTC', 'Z').replace(' ', 'T')),
  }));
  return { jobs: rows(boardKey(b), raw), complete: true };
};

export const ADZUNA_SEARCHES = ['fresher', 'trainee', 'software engineer', 'senior engineer', 'accountant', 'sales manager', 'data analyst', 'digital marketing', 'business development executive', 'customer support', 'operations executive'];

/**
 * https://developer.adzuna.com/docs/search and /docs/terms_of_service.
 * Their terms ask for a commercial licence when listings sit behind a login or a paywall, which is what this
 * product does, so keys alone do not switch it on. They also forbid contacting advertisers from their data,
 * so these jobs never get an apply_email, and each one shown must carry the Adzuna label.
 */
export const isAdzunaEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => Boolean(env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY && env.ADZUNA_COMMERCIAL_LICENCE === 'true');

const adzuna: Adapter = async (b, f) => {
  if (!isAdzunaEnabled()) throw new FeedError('Adzuna is not switched on');
  const q = new URLSearchParams({ app_id: process.env.ADZUNA_APP_ID!, app_key: process.env.ADZUNA_APP_KEY!, results_per_page: '50', what: b.slug, 'content-type': 'application/json' });
  const d = obj(await getJson(f, `https://api.adzuna.com/v1/api/jobs/in/search/1?${q}`));
  const raw = list(d.results, 'results').map((j): RawJob => ({
    id: str(j.id), title: str(j.title), company: str(obj(j.company).display_name), places: [withCountry(str(obj(j.location).display_name), 'in')], remote: false, text: htmlToText(str(j.description)), url: str(j.redirect_url), posted: iso(j.created), allowEmail: false,
  }));
  // The same job turns up in several searches, so all of them share one source name
  return { jobs: rows('adzuna:in', raw), complete: false };
};

const ADAPTERS: Record<Ats, Adapter> = { greenhouse, lever, levereu: lever, ashby, smartrecruiters, workable, recruitee, adzuna };

export const isAts = (s: string): s is Ats => Object.hasOwn(ADAPTERS, s);

export function fetchBoard(b: Board, f: Fetch = fetch): Promise<FetchResult> {
  return ADAPTERS[b.ats](b, f);
}
