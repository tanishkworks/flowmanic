export type PlanSlug = 'free_audit' | 'resume_remake' | 'auto_apply_400' | 'interview_bundle';

export interface PlanConfig {
  slug: PlanSlug;
  name: string;
  shortName: string;
  badge?: string;
  priceInr: number;
  turnaround: string;
  tagline: string;
  ctaLabel: string;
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
    'We rewrite your resume so hiring software can read it. For any job or internship in India, whether it is your first or your tenth. Start with the free check: your file is never uploaded.',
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
  /** Checkout pauses at this many customers we still owe work: a rewrite, or applications to jobs on their list. */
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
 * Whether the plan with matched jobs is on sale. With NEXT_PUBLIC_APPLICATIONS_OPEN=false it shows as "Opening soon"
 * and the resume rewrite is sold. Once it is open, it is the only plan, and the rewrite alone can no longer be bought.
 * The server checks this too, so nobody can pay early.
 */
export const applicationsOpen = process.env.NEXT_PUBLIC_APPLICATIONS_OPEN !== 'false';

/** Emailing companies for a customer is a separate step from selling matched jobs. Only the server reads this. */
export const companyEmailsOpen = applicationsOpen && process.env.COMPANY_EMAILS_OPEN === 'true';

/** The main plan costs `price` for the first `buyers` paid orders, and `after` for everyone later. lib/payments/launch.ts counts them. */
export const LAUNCH = { plan: 'interview_bundle', price: 999, buyers: 50, after: 1499 } as const;

/** Matched jobs run for this many days. Fewer than `promisedJobs` in that time, and a second rewrite is free.
 * `applications` is the most we send by hand for one customer. The team can send 40 to 50 a day in all, so weeklySlotCap must fit it. */
export const JOBS_PLAN = { days: 30, perDay: 10, promisedJobs: 10, applications: 20 } as const;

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
  // No longer sold. Kept so that old orders still show their name.
  {
    slug: 'auto_apply_400',
    name: 'Matched jobs',
    shortName: 'Matched jobs',
    priceInr: 199,
    turnaround: 'For 30 days',
    tagline: 'We find the open jobs that fit you.',
    ctaLabel: 'Find my jobs',
    applicationsTarget: 100,
    features: [],
  },
  {
    slug: 'interview_bundle',
    name: 'Resume, LinkedIn and jobs',
    shortName: 'Resume, LinkedIn, jobs',
    priceInr: LAUNCH.price,
    turnaround: 'Resume and LinkedIn in 48 hours, then 30 days of jobs',
    tagline: 'We rewrite your resume and LinkedIn, find openings that fit, and apply for you.',
    ctaLabel: 'Get started',
    applicationsTarget: JOBS_PLAN.days * JOBS_PLAN.perDay,
    features: [
      'Resume: every line rewritten for the job you want, as Word and PDF',
      'LinkedIn: a new headline and About section to paste in',
      'Jobs: 30 days of openings from company career pages, matched on role, city and experience',
      `We apply for you: a person sends up to ${JOBS_PLAN.applications} applications, for jobs or internships, with your permission`,
      `Fewer than ${JOBS_PLAN.promisedJobs} matched jobs in those 30 days? A second rewrite is free`,
      'One round of changes within 7 days',
    ],
    checkoutUrl: process.env.NEXT_PUBLIC_CHECKOUT_URL_BUNDLE || undefined,
  },
];

export function isPlanOpen(plan: PlanConfig): boolean {
  if (plan.slug === 'free_audit') return true;
  return plan.slug === (applicationsOpen ? 'interview_bundle' : 'resume_remake');
}

export const planMap: Record<PlanSlug, PlanConfig> = {
  free_audit: plans[0],
  resume_remake: plans[1],
  auto_apply_400: plans[2],
  interview_bundle: plans[3],
};

/** The one paid plan on sale. */
export const mainPlan = planMap[applicationsOpen ? 'interview_bundle' : 'resume_remake'];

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
export const EXPERIENCE_LEVELS = ['Student or fresher (0 yrs)', '0–1 year', '1–2 years', '3–5 years', '6–9 years', '10+ years'] as const;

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
    a: 'No. We rewrite resumes for an internship, a first job, a job change, a return to work after a break and senior roles. What we ask you changes with your experience: projects and internships if you are starting out, results and the size of what you ran if you are not.',
  },
  {
    q: 'I want an internship. Can you help?',
    a: `Yes. We rewrite your resume for the internship you want, from your studies, projects and anything you have built or run.${applicationsOpen ? ' We can apply for you too. The career pages we read have few internships at any time, so expect a short list.' : ''}`,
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
    q: applicationsOpen ? 'How do the matched jobs work?' : 'How will the matched jobs work?',
    a: `${applicationsOpen ? '' : 'This part is not open yet. '}You choose roles and cities. We search company career pages for open jobs that fit, and your dashboard shows them for ${JOBS_PLAN.days} days. With your permission, a person from our team applies to up to ${JOBS_PLAN.applications} of the best ones for you. You can apply to the rest yourself.`,
  },
  {
    q: 'Do you need my LinkedIn or Naukri password?',
    a: 'No, and please never share it with anyone. If a job post needs your own account, you apply to that one yourself.',
  },
  {
    q: 'How will I know what I applied to?',
    a: `${applicationsOpen ? 'Your dashboard lists' : 'When job matching opens, your dashboard will list'} each application with the company, job title, date and status.`,
  },
  {
    q: 'How many jobs will you find?',
    a: 'It depends on your role, city and experience, so we do not promise a number. Many roles have only a few dozen open jobs at your level at one time. We have the most for tech, sales, finance and support work in the big cities, and few or none for teaching, nursing and small towns.',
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
