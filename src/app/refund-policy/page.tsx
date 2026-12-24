import type { Metadata } from 'next';
import { brand } from '@/config/brand';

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
          <p>Last updated: 24 December 2026. To ask for a refund, email {mail} with your order ID.</p>

          <h2>1. Full refund within 24 hours</h2>
          <p>
            You get the full amount back if you email us within 24 hours of paying and we have not started work. Work has
            started once we begin rewriting your resume, or once the first matched job is ready for you.
          </p>

          <h2>2. Matched jobs plan</h2>
          <p>
            This plan is not open yet. If we stop it before its 30 days end, you get back the share of the fee for the
            days that were left. If we find no jobs for you in the first 7 days, you get its whole fee back.
          </p>

          <h2>3. No refund for missing interviews</h2>
          <p>Employers decide who they call. We do not refund a fee because interviews or a job offer did not follow.</p>

          <h2>4. Resume rewrite</h2>
          <p>
            If we never deliver the rewrite, you get its fee back. After we start, we do not refund a change of mind.
            One round of changes is included. Send us what
            you want changed within 7 days of delivery.
          </p>

          <h2>5. Cancelling</h2>
          <p>
            To cancel an order, email {mail}. You can pause a matched jobs plan in your dashboard at any time.
          </p>

          <h2>6. Double or failed payments</h2>
          <p>
            If you were charged twice, or money left your account and the order still shows as unpaid, email us the
            payment reference. We return any payment that did not buy anything.
          </p>

          <h2>7. How the money comes back</h2>
          <p>
            Refunds go back to the bank account, card or UPI ID you paid with. After we send a refund, your bank decides
            how many working days it takes to show up.
          </p>
        </div>
      </div>
    </div>
  );
}
