import type { Metadata } from 'next';
import { applicationsOpen, brand, JOBS_PLAN } from '@/config/brand';

export const metadata: Metadata = {
  alternates: { canonical: '/shipping-policy' },
  title: 'Delivery',
  description: `How and when ${brand.name} delivers what you buy. Everything is online, nothing is shipped.`,
};

export default function DeliveryPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 36, maxWidth: 'none' }}>
          Delivery
        </h1>
        <div className="prose-block">
          <p>Last updated: 29 December 2026.</p>
          <p>
            Everything we sell is delivered online, in your dashboard. Nothing is shipped to an address and there is no
            delivery charge.
          </p>

          <h2>How long it takes</h2>
          <ul>
            <li>Free resume check: at once, in your browser.</li>
            <li>Resume rewrite{applicationsOpen ? ', LinkedIn headline and About' : ''}: within {brand.remakeTurnaroundHours} hours, counted from when your payment is confirmed and we have your resume.</li>
            {applicationsOpen ? <li>Matched jobs: for {JOBS_PLAN.days} days after you approve the resume, up to {JOBS_PLAN.perDay} a day. Some days there are none.</li> : null}
            <li>UPI payments are checked by a person, within {brand.paymentCheckHours} hours. We email you when yours is confirmed.</li>
          </ul>

          <h2>If something is late</h2>
          <p>
            Email <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a> with your order ID. The{' '}
            <a href="/refund-policy">refund page</a> explains when you get money back.
          </p>
        </div>
      </div>
    </div>
  );
}
