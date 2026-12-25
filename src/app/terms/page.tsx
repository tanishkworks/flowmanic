import type { Metadata } from 'next';
import Link from 'next/link';
import { brand, formatInr, planMap } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/terms' },
  title: 'Terms of service',
  description: `The terms for using ${brand.name}: what you buy, how it is delivered, and what each side is responsible for.`,
};

const rewrite = planMap.resume_remake;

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
            Last updated: 25 December 2026. These terms apply when you create an account or buy a service on {brand.name}{' '}
            ({brand.domain}).
          </p>

          <h2>1. What we sell</h2>
          <p>
            We sell one service: a resume rewrite for {formatInr(rewrite.priceInr)}. We rewrite the text and layout of your resume and give
            you a PDF and a Word file, with one round of changes within 7 days. We also have a free resume check, which
            needs no account.
          </p>
          <p>
            {brand.name} is a document writing service. We are not a recruiter or a placement agency, we do not act for
            employers, and we do not apply to jobs for you.
          </p>

          <h2 id="delivery">2. How and when we deliver</h2>
          <p>
            Everything is delivered online, in your dashboard. Nothing is shipped and there is no delivery charge. The
            resume check shows its result at once. A rewrite arrives within {brand.remakeTurnaroundHours} hours of
            your payment being confirmed and your resume reaching us, whichever is later. A person checks each UPI payment
            within {brand.paymentCheckHours} hours.
          </p>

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
            You decide where to send your resume and you send it yourself. {brand.name} does not contact employers for you.
          </p>

          <h2>6. Prices and payment</h2>
          <p>
            Prices are in Indian rupees and you pay once per order. Payment is by UPI or through Razorpay, depending on
            what checkout offers. A person checks UPI payments by hand. Work starts after the payment is confirmed. Cancellation and refunds follow our{' '}
            <Link href="/refund-policy">refund policy</Link>.
          </p>

          <h2>7. When we may stop</h2>
          <p>
            We may stop work on an order if the details in it are false or belong to someone else. If we stop for a reason
            that is not your doing, you can ask for the undelivered share of your fee.
          </p>

          <h2>8. What may come later</h2>
          <p>
            We plan to offer a list of open jobs that fit your resume, with links, so you can apply yourself. It is not
            open and cannot be bought. If it opens, we will add its terms here first.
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
