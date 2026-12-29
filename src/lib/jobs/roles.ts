/** Compares the role a customer typed with a job title, using groups of names for the same kind of work. */

const GROUPS: Record<string, RegExp> = {
  frontend: /\bfront.?end\b|\breact(?:\.?js)?\b|\bangular\b|\bvue\b|\bui (?:developer|engineer)|\bjavascript\b/,
  backend: /\bback.?end\b|\bnode(?:\.?js)?\b|\bdjango\b|\bspring boot\b|\bgolang\b|\bapi developer\b/,
  fullstack: /\bfull.?stack\b|\bmern\b|\bmean stack\b/,
  mobile: /\b(?:android|ios|flutter|react native|mobile (?:app )?(?:developer|engineer)|app developer)\b/,
  software: /\bsoftware (?:developer|engineer|development|programmer|engineering|trainee|intern)|\b(?:sde|swe|sdet|programmer|coder)\b|\bweb (?:developer|development|designer & developer)|\b(?:java|python|php|\.net|dot net|c\+\+|ruby|salesforce|sap abap|wordpress|application|platform|systems?) (?:software )?(?:developer|engineer|programmer)|\bdeveloper\b|\bmember of technical staff\b|\bgraduate engineer(?:ing)? trainee\b|\bforward deployed engineer\b|\bsolutions? engineer\b|\b(?:it|technology) (?:trainee|graduate)\b/,
  qa: /\b(?:qa|quality assurance|sdet|test(?:er|ing)?(?: engineer| analyst)?|automation (?:engineer|tester))\b/,
  devops: /\b(?:devops|sre|site reliability|cloud (?:engineer|support|operations)|platform engineer|infrastructure engineer|system administrator|sysadmin|linux administrator)\b/,
  security: /\b(?:security (?:analyst|engineer|operations)|soc analyst|cyber ?security|information security|penetration)\b/,
  dataanalyst: /\b(?:data analy(?:st|tics|sis)|business intelligence|bi (?:analyst|developer|engineer)|mis (?:executive|analyst)|reporting analyst|analytics (?:associate|analyst|engineer|executive|intern)|product analyst|research analyst|insights analyst|sql analyst|power bi|tableau)\b|\banalyst.{0,12}\b(?:data|analytics|insights|reporting|mis)\b/,
  datascience: /\b(?:data scien(?:ce|tist)|machine learning|ml engineer|ai engineer|ai\/ml|applied scientist|nlp|computer vision|deep learning|generative ai|genai)\b/,
  dataengineer: /\b(?:data engineer(?:ing)?|etl|big data|data platform)\b/,
  businessanalyst: /\b(?:business analy(?:st|tics|sis)|strategy (?:analyst|associate)|business operations|program analyst|management trainee|founder'?s office|consult(?:ant|ing) (?:analyst|associate)?|associate consultant)\b/,
  product: /\b(?:product (?:manager|management|owner|associate|intern|operations)|apm)\b/,
  design: /\b(?:ui\/?.?ux|ux\/?.?ui|ux|ui|product design(?:er)?|graphic design(?:er)?|visual design(?:er)?|designer|motion graphics|video editor)\b/,
  marketing: /\b(?:marketing|seo|sem|social media|growth|performance market|brand (?:executive|associate|manager|intern)|campaign|email marketing|ppc|google ads|community (?:manager|associate|executive))\b/,
  content: /\b(?:content|copywriter|copy writer|writer|editor|editorial|technical writ(?:er|ing))\b/,
  sales: /\b(?:sales|business development|account (?:development|management)|partnerships?|asm|collections?|bde|bda|sdr|bdr|inside sales|pre.?sales|field (?:sales|executive)|tele.?(?:sales|caller|calling|marketing)|relationship (?:manager|executive|officer)|key accounts?|kam|accounts? manager|account executive|lead gen(?:eration)?|edc|qr|soundbox|merchant (?:acquisition|onboarding)|territory|channel (?:sales|executive)|counsell?or|sales advisor)\b/,
  support: /\b(?:customer (?:support|service|care|success|experience|relationship|service)|technical support|tech support|support (?:engineer|associate|executive|specialist|analyst|representative)|help ?desk|service desk|chat (?:support|process)|voice process|call cent(?:er|re)|bpo|client (?:support|servicing|services)|product support|it support)\b/,
  operations: /\b(?:operations?|ops|back.?office|process (?:associate|executive|analyst)|data entry|fulfil?lment|onboarding|risk ops|payment operations|transaction|kyc|claims (?:associate|processor)|coordinator|admin(?:istrative)? (?:executive|assistant|associate))\b/,
  supplychain: /\b(?:supply chain|logistics|procurement|purchase (?:executive|officer)|sourcing (?:executive|analyst)|warehouse|inventory|dispatch|hub (?:manager|in.?charge))\b/,
  hr: /\b(?:hr|human resources?|recruit(?:er|ment|ing)|talent acquisition|people (?:operations|partner|associate)|payroll)\b/,
  finance: /\b(?:financ(?:e|ial)|account(?:s(?! managers?\b| executives? sales)|ants?|ing)|audit(?:or)?|tax(?:ation)?|accounts (?:payable|receivable)|general ledger|treasury|fund accounting|credit (?:analyst|officer|risk)|investment|equity research|bookkeep(?:er|ing)|billing)\b/,
  hardware: /\b(?:embedded|firmware|vlsi|rtl|hardware|asic|fpga|electronics|physical design)\b/,
  mechanical: /\b(?:mechanical|cad|design engineer|production engineer|manufacturing|maintenance|hvac|quality engineer|automobile)\b/,
  civil: /\b(?:civil|structural|site engineer|quantity survey(?:or|ing)|autocad|bim|geotechnical)\b/,
  electrical: /\b(?:electrical)\b/,
  teaching: /\b(?:teach(?:er|ing)|tutor|academic|instructor|trainer|faculty|subject matter expert|sme)\b/,
  hospitality: /\b(?:chef|commis|cook|kitchen|housekeeping|front office|guest (?:service|relation)|gsa|food (?:&|and) beverage|f&b|steward|waiter|waitress|hostess|restaurant|bar(?:tender| )|barista|concierge|spa|bellboy|laundry|hotel)\b/,
  healthcare: /\b(?:nurse|nursing|pharmac(?:ist|y)|medical|clinical|lab(?:oratory)? (?:technician|analyst)|microbiolog\w*|biotech\w*|patient)\b/,
  legal: /\b(?:legal|lawyer|paralegal|advocate|company secretary|contracts? (?:analyst|manager))\b/,
};

/** Different groups a person applies across, and how close they are (1 = the same). */
const NEAR: [string, string, number][] = [
  ['software', 'frontend', 0.85], ['software', 'backend', 0.9], ['software', 'fullstack', 0.95], ['software', 'mobile', 0.7], ['software', 'qa', 0.5], ['software', 'devops', 0.5],
  ['fullstack', 'frontend', 0.85], ['fullstack', 'backend', 0.85], ['frontend', 'mobile', 0.5], ['backend', 'dataengineer', 0.5], ['devops', 'security', 0.4],
  ['dataanalyst', 'businessanalyst', 0.75], ['dataanalyst', 'dataengineer', 0.5], ['dataanalyst', 'datascience', 0.6], ['datascience', 'dataengineer', 0.6], ['dataanalyst', 'operations', 0.3],
  ['businessanalyst', 'product', 0.5], ['businessanalyst', 'operations', 0.55], ['marketing', 'content', 0.75], ['marketing', 'sales', 0.4], ['marketing', 'design', 0.3],
  ['sales', 'support', 0.5], ['support', 'operations', 0.65], ['operations', 'supplychain', 0.7], ['operations', 'hr', 0.3], ['operations', 'finance', 0.35], ['mechanical', 'electrical', 0.5], ['hardware', 'electrical', 0.5],
];

/** Words that say nothing about the kind of work */
const FILLER = new Set('a an and or the of for in at to with intern internship trainee fresher freshers graduate junior jr senior sr associate executive assistant manager lead leader head officer specialist engineer developer analyst representative role job jobs entry level full time part i ii iii iv new hiring urgent india remote'.split(' '));

export const groupsOf = (title: string): string[] => {
  const t = title.toLowerCase().replace(/[_|/,()[\]-]+/g, ' ').replace(/\s+/g, ' ');
  const raw = title.toLowerCase();
  return Object.keys(GROUPS).filter((g) => GROUPS[g].test(t) || GROUPS[g].test(raw));
};
const stem = (w: string) => w.replace(/(?:ing|ers?|ment|ions?|s)$/, '');
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1 && !FILLER.has(w)).map(stem));

/** 0 to 1: how close a job title is to one wanted role. */
export function roleSimilarity(wanted: string, title: string): number {
  const a = groupsOf(wanted);
  const b = groupsOf(title);
  let best = 0;
  for (const x of a) for (const y of b) best = Math.max(best, x === y ? 1 : (NEAR.find(([p, q]) => (p === x && q === y) || (p === y && q === x))?.[2] ?? 0));
  // Titles that mix fields ("Data Operations Sales") are a weaker sign than a clean one
  if (best === 1 && b.length > 2) best = 0.9;
  const w = tokens(wanted);
  const t = tokens(title);
  if (w.size) {
    const shared = [...w].filter((x) => t.has(x)).length / w.size;
    best = Math.max(best, a.length ? shared * 0.6 : shared);
  }
  return best;
}
export const bestRole = (roles: string[], title: string): number => Math.max(0, ...roles.map((r) => roleSimilarity(r, title)));

/** Groups that hold very different work: a nurse and a clinical marketing manager are both healthcare. */
const WIDE = new Set(['healthcare', 'teaching', 'hospitality', 'mechanical', 'legal', 'operations', 'supplychain']);

/** Whether a title is close enough to be shown without anyone reading the post. In a wide group the words must match too. */
export function clearlyFits(roles: string[], title: string): boolean {
  const words = [...tokens(title)];
  return roles.some((r) => {
    if (roleSimilarity(r, title) < 0.8) return false;
    const same = groupsOf(r).filter((g) => groupsOf(title).includes(g));
    const wanted = [...tokens(r)];
    if (!same.length || !same.every((g) => WIDE.has(g)) || !wanted.length) return true;
    return wanted.some((w) => words.some((x) => x.slice(0, 4) === w.slice(0, 4)));
  });
}
