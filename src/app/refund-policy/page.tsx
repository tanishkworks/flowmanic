import type { Metadata } from 'next';
import { applicationsOpen, brand, JOBS_PLAN } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/refund-policy' },
  title: 'Refunds and cancellation',
  description: `When you can cancel a ${brand.name} order and get your money back, and how changes to your resume work.`,
};

export default function RefundPolicyPage() {
  const mail = <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>;
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 36, maxWidth: 'none' }}>
          Refunds and cancellation
        </h1>
        <div className="prose-block">
          <p>Last updated: 29 December 2026. To ask for a refund, email {mail} with your order ID.</p>

          <h2>1. Full refund within 24 hours</h2>
          <p>
            You get the full amount back if you email us within 24 hours of paying and we have not started work. Work has
            started once we begin rewriting your resume.
          </p>

          <h2>2. {applicationsOpen ? 'Resume and LinkedIn' : 'Resume rewrite'}</h2>
          <p>
            If we never deliver the rewrite, you get your money back. After we start, we do not refund a change of mind.
            One round of changes is included. Send us what
            you want changed within 7 days of delivery.
          </p>

          {applicationsOpen ? (
            <p>
              If we list fewer than {JOBS_PLAN.promisedJobs} matched jobs in your {JOBS_PLAN.days} days, you get a second
              rewrite free, for another role if you like. That is instead of a refund.
            </p>
          ) : null}

          <h2>3. No refund for missing interviews</h2>
          <p>Employers decide who they call. We do not refund a fee because interviews or a job offer did not follow.</p>

          <h2>4. Cancelling</h2>
          <p>
            To cancel an order, email {mail}.
          </p>

          <h2>5. Double or failed payments</h2>
          <p>
            If you were charged twice, or money left your account and the order still shows as unpaid, email us the
            payment reference. We return any payment that did not buy anything.
          </p>

          <h2>6. How the money comes back</h2>
          <p>
            Refunds go back to the bank account, card or UPI ID you paid with. After we send a refund, your bank decides
            how many working days it takes to show up.
          </p>
        </div>
      </div>
    </div>
  );
}
