/** Indian places: which jobs are in India, and which customer city fits which job. */

const CITIES: [string, string[]][] = [
  ['bengaluru', ['bengaluru', 'bangalore', 'banglore', 'bengalore', 'blr']],
  ['delhi', ['new delhi', 'delhi']],
  ['gurugram', ['gurugram', 'gurgaon', 'gurugaon']],
  ['noida', ['greater noida', 'noida']],
  ['ghaziabad', ['ghaziabad']],
  ['faridabad', ['faridabad']],
  ['mumbai', ['mumbai', 'bombay']],
  ['navi mumbai', ['navi mumbai']],
  ['thane', ['thane']],
  ['hyderabad', ['hyderabad', 'secunderabad', 'telangana']],
  ['pune', ['pune', 'pimpri', 'chinchwad']],
  ['chennai', ['chennai', 'madras']],
  ['kolkata', ['kolkata', 'calcutta']],
  ['ahmedabad', ['ahmedabad', 'amdavad']],
  ['kochi', ['kochi', 'cochin', 'ernakulam']],
  ['thiruvananthapuram', ['thiruvananthapuram', 'trivandrum']],
  ['vadodara', ['vadodara', 'baroda']],
  ['mysuru', ['mysuru', 'mysore']],
  ['visakhapatnam', ['visakhapatnam', 'vizag']],
  ['chandigarh', ['chandigarh']],
  ['mohali', ['mohali']],
  ['panchkula', ['panchkula']],
  ['prayagraj', ['prayagraj', 'allahabad']],
  ['goa', ['goa', 'panaji']],
  ...[
    'jaipur', 'lucknow', 'indore', 'bhopal', 'coimbatore', 'madurai', 'nagpur', 'nashik', 'surat', 'rajkot', 'gandhinagar', 'bhubaneswar', 'patna', 'ranchi', 'raipur', 'guwahati', 'dehradun',
    'kanpur', 'varanasi', 'agra', 'meerut', 'ludhiana', 'amritsar', 'jalandhar', 'jodhpur', 'udaipur', 'kota', 'gwalior', 'jabalpur', 'aurangabad', 'kolhapur', 'solapur', 'vijayawada', 'guntur',
    'tirupati', 'warangal', 'hubli', 'mangalore', 'mangaluru', 'belgaum', 'kozhikode', 'thrissur', 'tiruchirappalli', 'trichy', 'vellore', 'hosur', 'jamshedpur', 'dhanbad', 'siliguri', 'srinagar', 'jammu', 'shimla', 'manesar', 'sonipat', 'puducherry', 'pondicherry',
  ].map((c): [string, string[]] => [c, [c]]),
];
/** Cities people treat as one job market. A job that only says "Delhi NCR" fits every city in the group. */
const REGIONS: [string, RegExp, string[]][] = [
  ['ncr', /\b(?:ncr|delhi.?ncr|national capital region)\b/i, ['delhi', 'gurugram', 'noida', 'ghaziabad', 'faridabad', 'manesar', 'sonipat']],
  ['mumbai region', /\b(?:mmr|mumbai metropolitan|mumbai suburban)\b/i, ['mumbai', 'navi mumbai', 'thane']],
  ['tricity', /\btricity\b/i, ['chandigarh', 'mohali', 'panchkula']],
];
const STATES = /\b(?:karnataka|maharashtra|tamil ?n[aā]du|uttar pradesh|haryana|telangana|west bengal|gujarat|kerala|rajasthan|madhya pradesh|andhra pradesh|punjab|odisha|bihar|jharkhand|assam|chhattisgarh|uttarakhand)\b/i;
/** Words that say nothing about where in the country a job is */
const NOWHERE = /\b(?:india|ind|in|remote|hybrid|on.?site|office|flexible|multiple|various|several|any|all|pan|anywhere|across|locations?|cit(?:y|ies)|or|and|home|based|work|from|field)\b|[^\p{L}]/giu;
const OTHER_COUNTRY = /\b(?:pakistan|bangladesh|sri lanka|nepal|usa|united states|u\.s\.|canada|united kingdom|uk|germany|singapore|australia|philippines|mexico|brazil|poland|ireland|new york|indiana|california|ohio)\b/i;
const CITY_RE = new RegExp(`\\b(?:${CITIES.flatMap(([, a]) => a).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
const ALIAS = new Map(CITIES.flatMap(([c, a]) => a.map((x): [string, string] => [x, c])));

/** One place string ("Bengaluru, Karnataka", "Remote - India"). Multi-place strings are split by the caller. */
export function isIndianPlace(place: string): boolean {
  if (/\bindia\b/i.test(place)) return true;
  if (OTHER_COUNTRY.test(place)) return false;
  return new RegExp(CITY_RE.source, 'i').test(place) || STATES.test(place) || REGIONS.some(([, re]) => re.test(place));
}

/** "Remote (Worldwide)" is open to India. Plain "Remote" is not enough: it usually means the company's own country. */
export const isWorldwideRemote = (place: string): boolean => /\bremote\b/i.test(place) && /\b(?:worldwide|anywhere|global|globally)\b/i.test(place) && !OTHER_COUNTRY.test(place);

export function citiesIn(place: string): Set<string> {
  const out = new Set<string>();
  for (const m of place.matchAll(CITY_RE)) out.add(ALIAS.get(m[0].toLowerCase())!);
  return out;
}

const regionsIn = (place: string) => REGIONS.filter(([, re]) => re.test(place));

export type PlaceFit = 'city' | 'country' | 'remote' | null;

/** How a job's place fits what the customer picked. null = it does not fit. */
export function placeFits(jobLocation: string, jobRemote: boolean, wanted: string[], remoteOk: boolean): PlaceFit {
  const wants = wanted.map((w) => w.trim()).filter(Boolean);
  const anywhere = !wants.length || wants.some((w) => /^(?:any(?:where)?|all|pan|all over|across)?[\s-]*(?:in )?(?:india)?$|\banywhere\b|\bpan.?india\b|\ball india\b/i.test(w));
  const jobCities = citiesIn(jobLocation);
  const jobRegions = regionsIn(jobLocation);
  for (const w of wants) {
    if (/\bremote\b|work from home|\bwfh\b/i.test(w) && jobRemote) return 'remote';
    const cities = citiesIn(w);
    const regions = regionsIn(w);
    // The customer said "Delhi NCR": every city in it is fine
    for (const [, , members] of regions) for (const c of members) cities.add(c);
    if (jobRegions.some((r) => regions.includes(r))) return 'city';
    for (const c of cities) if (jobCities.has(c) || jobRegions.some(([, , members]) => members.includes(c))) return 'city';
    if (!cities.size && w.length > 2 && !/remote|india/i.test(w) && jobLocation.toLowerCase().includes(w.toLowerCase())) return 'city';
  }
  if (jobRemote && remoteOk) return 'remote';
  if (anywhere) return 'country';
  // The post names no place inside India ("India", "Multiple locations, India"): the customer's city can still be right.
  // A town we do not know ("Tiruppur, TN, India") is still a town, and not theirs.
  if (!jobCities.size && !jobRegions.length && !jobRemote && !jobLocation.replace(NOWHERE, '').trim()) return 'country';
  return null;
}
