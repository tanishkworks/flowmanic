export type PlanSlug = 'free_audit' | 'resume_remake' | 'auto_apply_400' | 'interview_bundle';

export interface PlanConfig {
  slug: PlanSlug;
  name: string;
  shortName: string;
  badge?: string;
  priceInr: number;
  originalPriceInr?: number;
  turnaround: string;
  tagline: string;
  ctaLabel: string;
  featured?: boolean;
  applicationsTarget: number;
  features: string[];
  checkoutUrl?: string;
}

/** Anything that is not a real-looking UPI ID, or the old placeholder, counts as empty. */
export function cleanUpiId(raw: string): string {
  const id = raw.trim();
  return /^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/i.test(id) && id.toLowerCase() !== 'flowmanic@upi' ? id : '';
}

export const brand = {
  name: 'Flowmanic',
  domain: 'flowmanic.tech',
  url: process.env.NEXT_PUBLIC_SITE_URL || 'https://www.flowmanic.tech',
  tagline: 'Resumes that hiring software can read',
  shortTagline: 'We rewrite your resume so hiring software can read it.',
  description:
    'We rewrite your resume so hiring software can read it. For any job in India, whether it is your first or your tenth, ₹499. Start with the free check: your file is never uploaded.',
  supportEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'hello@flowmanic.tech',
  /** Empty until NEXT_PUBLIC_SUPPORT_WHATSAPP is set. WhatsApp buttons stay hidden while empty. */
  supportWhatsapp: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '',
  supportWhatsappDigits: (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').replace(/\D/g, ''),
  adminEmails: (process.env.ADMIN_EMAILS || process.env.NEXT_PUBLIC_ADMIN_EMAILS || 'hello@flowmanic.tech')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  location: 'India · Remote Operations',
  linkedinUrl: process.env.NEXT_PUBLIC_LINKEDIN_URL || 'https://www.linkedin.com/company/flowmanic/',
  xUrl: process.env.NEXT_PUBLIC_X_URL || '',
  /** Only the server knows it (UPI_ID). Customers get it at checkout. While empty, nobody can pay by UPI. */
  upiId: cleanUpiId(process.env.UPI_ID || process.env.NEXT_PUBLIC_UPI_ID || ''),
  upiPayeeName: process.env.NEXT_PUBLIC_UPI_PAYEE_NAME || 'Flowmanic',
  weeklySlotCap: 15,
  dailyApplicationPace: 'up to 40 a day',
  remakeTurnaroundHours: 48,
  /** How long a person may take to check a UPI payment. */
  paymentCheckHours: 24,
  /** Checkout pauses at this many undelivered rewrites, so the promised time stays possible. */
  openRewriteCap: 5,
  keywords: [
    'Flowmanic',
    'flowmanic.tech',
    'ATS resume remake India',
    'free ATS resume audit',
    'resume rewrite India',
    'resume writing service India',
    'resume for experienced professionals India',
  ],
} as const;

/**
 * Whether the plans that include sending applications can be bought.
 * They show as "opening soon" until NEXT_PUBLIC_APPLICATIONS_OPEN=true. Turn it on once every step in the README's "Going live" list is done.
 * The server checks this too, so nobody can pay for them early.
 */
export const applicationsOpen = process.env.NEXT_PUBLIC_APPLICATIONS_OPEN === 'true';

export const plans: PlanConfig[] = [
  {
    slug: 'free_audit',
    name: 'Free resume check',
    shortName: 'Resume check',
    priceInr: 0,
    turnaround: 'In a few seconds',
    tagline: 'A score, and every line to fix.',
    ctaLabel: 'Check my resume',
    applicationsTarget: 0,
    features: [
      'A score out of 100 and two of your lines rewritten, before you sign in',
      'Every line to fix, marked on your own page, once you sign in free',
      'A skills match with any job post',
      'Your file is never uploaded',
    ],
  },
  {
    slug: 'resume_remake',
    name: 'Resume rewrite',
    shortName: 'Resume rewrite',
    priceInr: 499,
    turnaround: 'Within 48 hours of your payment being confirmed',
    tagline: 'Every line rewritten for the job you want.',
    ctaLabel: 'Get my resume rewritten',
    featured: true,
    applicationsTarget: 0,
    features: [
      'One clean column that hiring software can read',
      'Words matched to job posts for your role',
      'You see the exact text hiring software reads, before and after',
      'A Word file you can edit, and a PDF',
      'One round of changes within 7 days',
    ],
    checkoutUrl: process.env.NEXT_PUBLIC_CHECKOUT_URL_REMAKE || undefined,
  },
  {
    slug: 'auto_apply_400',
    name: 'Matched jobs',
    shortName: 'Matched jobs',
    priceInr: 199,
    turnaround: 'For 30 days',
    tagline: 'We find the open jobs that fit you.',
    ctaLabel: 'Find my jobs',
    applicationsTarget: 100,
    features: [
      'Open jobs from company career pages, matched on role, city and experience',
      'A daily list of links with your answers ready to copy',
      'Every application in one dashboard',
    ],
    checkoutUrl: process.env.NEXT_PUBLIC_CHECKOUT_URL_AUTO_APPLY || undefined,
  },
  {
    slug: 'interview_bundle',
    name: 'Rewrite and matched jobs',
    shortName: 'Both together',
    priceInr: 599,
    originalPriceInr: 698,
    turnaround: 'Rewrite in 48 hours, then 30 days of jobs',
    tagline: 'Your resume first, then the jobs that fit it.',
    ctaLabel: 'Get both',
    applicationsTarget: 100,
    features: [
      'Everything in the resume rewrite',
      'Everything in the matched jobs plan',
      'The search starts after you approve the resume',
    ],
    checkoutUrl: process.env.NEXT_PUBLIC_CHECKOUT_URL_BUNDLE || undefined,
  },
];

export function isPlanOpen(plan: PlanConfig): boolean {
  return plan.applicationsTarget === 0 || applicationsOpen;
}

export const planMap: Record<PlanSlug, PlanConfig> = {
  free_audit: plans[0],
  resume_remake: plans[1],
  auto_apply_400: plans[2],
  interview_bundle: plans[3],
};

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/** True once a real support number is configured. */
export const hasWhatsapp = brand.supportWhatsappDigits.length >= 10;

export function whatsappUrl(message: string, phone?: string): string {
  const digits = (phone || brand.supportWhatsappDigits).replace(/\D/g, '');
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
}

/** The choices for years of experience, at checkout and in the dashboard. Matching uses the first number of each. */
export const EXPERIENCE_LEVELS = ['Fresher (0 yrs)', '0–1 year', '1–2 years', '3–5 years', '6–9 years', '10+ years'] as const;

/** Made-up rows that show what the tracker looks like. The homepage labels them as a sample. */
export const trackerPreviewRows = [
  { company: 'FinLedger', role: 'Senior Software Engineer', platform: 'Email', date: '18 Dec', status: 'interview' },
  { company: 'StackMint Labs', role: 'Accounts Manager', platform: 'Email', date: '18 Dec', status: 'applied' },
  { company: 'ClearLedger', role: 'Sales Lead, West India', platform: 'Link', date: '17 Dec', status: 'applied' },
  { company: 'MetricPulse', role: 'Data Analyst, fresher', platform: 'Email', date: '17 Dec', status: 'applied' },
  { company: 'Parcelwala', role: 'Operations Manager', platform: 'Link', date: '16 Dec', status: 'applied' },
] as const;

export const careersFaqs = [
  {
    q: 'Is this only for freshers?',
    a: 'No. We rewrite resumes for a first job, a job change, a return to work after a break and senior roles. What we ask you changes with your experience: projects and internships if you are starting out, results and the size of what you ran if you are not.',
  },
  {
    q: 'What is an ATS?',
    a: 'Applicant tracking software. Many companies use it to store and search the resumes they receive. If it cannot read your layout, or your resume never uses the words in the job post, you are harder to find.',
  },
  {
    q: 'Why pay when ChatGPT can rewrite my resume for free?',
    a: 'If you know which job posts to compare against and will check every line it writes, ChatGPT may be enough. We do that work for you: we rewrite each line for your role, fix the layout, test that the PDF reads correctly, and send you files you can edit.',
  },
  {
    q: 'How will the matched jobs plan work?',
    a: 'It is not open yet. You choose roles and cities. We search company career pages for open jobs that fit, and your dashboard gives you each link with your answers ready. You press Apply.',
  },
  {
    q: 'Do you need my LinkedIn or Naukri password?',
    a: 'No, and please never share it with anyone. On job sites you apply yourself, using the links and answers we prepare.',
  },
  {
    q: 'How will I know what I applied to?',
    a: 'When job matching opens, your dashboard will list each application with the company, job title, date and status.',
  },
  {
    q: 'How many jobs will you find?',
    a: 'It depends on your role, city and experience, so we do not promise a number. Many roles have only a few dozen open jobs at your level at one time. We would rather show you fewer than fill the list with jobs that do not fit.',
  },
  {
    q: 'Do you guarantee interviews or a job?',
    a: 'No. Employers decide who they call. We are responsible for the resume, not for their decision.',
  },
  {
    q: 'Can I get a refund?',
    a: 'You get everything back if you email us within 24 hours of paying and we have not started work. If we never deliver, you get your money back too. We do not refund because interviews did not follow. The resume rewrite includes one round of changes within 7 days.',
  },
] as const;
