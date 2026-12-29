import type { Metadata } from 'next';
import Link from 'next/link';
import { applicationsOpen, brand, formatInr, JOBS_PLAN, LAUNCH, mainPlan } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/terms' },
  title: 'Terms of service',
  description: `The terms for using ${brand.name}: what you buy, how it is delivered, and what each side is responsible for.`,
};

export default function TermsPage() {
  const mail = <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>;
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 36, maxWidth: 'none' }}>
          Terms of service
        </h1>
        <div className="prose-block">
          <p>
            Last updated: 29 December 2026. These terms apply when you create an account or buy a service on {brand.name}{' '}
            ({brand.domain}).
          </p>

          <h2>1. What we sell</h2>
          <p>
            {applicationsOpen
              ? `We sell one plan. It costs ${formatInr(LAUNCH.price)} for the first ${LAUNCH.buyers} paid orders and ${formatInr(LAUNCH.after)} after that. We rewrite the text and layout of your resume and give you a PDF and a Word file, with one round of changes within 7 days. We write a new LinkedIn headline and About section for you to paste in. Then we list matched jobs and internships for ${JOBS_PLAN.days} days and, if you allow it, apply to up to ${JOBS_PLAN.applications} openings for you.`
              : `We sell one service: a resume rewrite for ${formatInr(mainPlan.priceInr)}. We rewrite the text and layout of your resume and give you a PDF and a Word file, with one round of changes within 7 days.`}{' '}
            We also have a free resume check. It shows a score without an account, and the full result after you sign in.
          </p>
          <p>
            {brand.name} is a writing{applicationsOpen ? ' and job search' : ''} service. We are not a recruiter or a placement agency, we do not act for
            employers, {applicationsOpen ? 'and we apply to jobs for you only with your permission' : 'and we do not apply to jobs for you'}.
          </p>

          <h2 id="delivery">2. How and when we deliver</h2>
          <p>
            Everything is delivered online, in your dashboard. Nothing is shipped and there is no delivery charge. The
            resume check shows its result at once. A rewrite arrives within {brand.remakeTurnaroundHours} hours of
            your payment being confirmed and your resume reaching us, whichever is later. A person checks each UPI payment
            within {brand.paymentCheckHours} hours.
          </p>
          {applicationsOpen ? (
            <p>
              The {JOBS_PLAN.days} days of matched jobs start with your first list, after you approve the rewritten resume.
              Each day we add up to {JOBS_PLAN.perDay} open jobs from company career pages that fit the role, cities and
              experience you gave. Some days there are none. If we list fewer than {JOBS_PLAN.promisedJobs} jobs in those{' '}
              {JOBS_PLAN.days} days, you can ask for a second rewrite of your resume, for another role, at no cost.
            </p>
          ) : null}

          <h2>3. No promise of a job</h2>
          <p>
            We do not guarantee an ATS score at any company, a reply, an interview or a job. Employers decide that. The{' '}
            <Link href="/refund-policy">refund policy</Link> says when you get your money back.
          </p>

          <h2>4. What we ask of you</h2>
          <p>
            Your resume and answers must be true, and they must be yours. Read the finished resume before
            you use it, because it is what you send to employers.
          </p>
          <p>
            We write only from your resume and the answers you gave. AI can make mistakes, so read what we send you and
            tell us quickly if something is wrong.
          </p>
          <p>
            Never give us your LinkedIn, Naukri or Google password. Job sites have their own rules, and you are
            responsible for following them when you apply there.
          </p>

          <h2>5. What you do with your resume</h2>
          <p>
            {applicationsOpen
              ? `If you tick the permission in your dashboard, a person from our team applies to openings that fit the roles and cities you chose. They send the resume you approved, your contact details and the answers you gave, in your name. We send up to ${JOBS_PLAN.applications} applications in your ${JOBS_PLAN.days} days; it can be fewer when few openings fit. We do not make accounts for you, use your passwords or enter one-time codes, so posts that need those stay on your list for you. You can take the permission back in the dashboard at any time. Applications already sent cannot be taken back. You decide about everything else you do with your resume.`
              : `You decide where to send your resume and you send it yourself. ${brand.name} does not contact employers for you.`}
          </p>

          <h2>6. Prices and payment</h2>
          <p>
            Prices are in Indian rupees and you pay once per order. Payment is by UPI. A person checks UPI payments by
            hand. Work starts after the payment is confirmed. Cancellation and refunds follow our{' '}
            <Link href="/refund-policy">refund policy</Link>.
          </p>

          <h2>7. When we may stop</h2>
          <p>
            We may stop work on an order if the details in it are false or belong to someone else. If we stop for a reason
            that is not your doing, you can ask for the undelivered share of your fee.
          </p>

          <h2>{applicationsOpen ? '8. About the job lists' : '8. What may come later'}</h2>
          <p>
            {applicationsOpen
              ? 'Matching is automatic and can be wrong. The jobs belong to the companies that posted them, and they can change or close a post at any time. Read each post before you apply.'
              : 'We plan to offer a list of open jobs that fit your resume, with links, so you can apply yourself. It is not open and cannot be bought. If it opens, we will add its terms here first.'}
          </p>

          <h2>9. Contact</h2>
          <p>
            Questions and complaints: {mail}. How we handle your data is in the <Link href="/privacy">privacy policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
