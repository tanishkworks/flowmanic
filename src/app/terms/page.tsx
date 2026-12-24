import type { Metadata } from 'next';
import Link from 'next/link';
import { brand } from '@/config/brand';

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
            Last updated: 24 December 2026. These terms apply when you create an account or buy a service on {brand.name}{' '}
            ({brand.domain}).
          </p>

          <h2>1. What we provide</h2>
          <p>
            We check resumes, rewrite resumes, and offer matched jobs plans. In a matched jobs plan, AI looks for open
            jobs that fit your roles, cities and experience. If a job post gives an email address for applications, and you have allowed Gmail, we write a short email and send it from your own Gmail with your resume attached. For other jobs, your dashboard
            gives you the link with your answers ready, and you apply on that site yourself.
          </p>

          <h2 id="delivery">2. How and when we deliver</h2>
          <p>
            Everything is delivered online, in your dashboard. Nothing is shipped and there is no delivery charge. A
            resume check shows its result at once. A rewrite arrives within {brand.remakeTurnaroundHours} hours of receiving
            your details. A matched jobs plan runs for 30 days after your setup is complete: your preferences and a resume you have approved. It is not open yet.
          </p>
          <p>
            Sending starts at 10 emails a day and grows to {brand.dailyApplicationPace}, on weekdays in working hours. This applies only if you connect Gmail.
          </p>

          <h2>3. No promise of a job</h2>
          <p>
            We do not guarantee an ATS score at any company, a reply, an interview or a job. Employers decide that. How many matched jobs we find depends on your role, city and experience. The{' '}
            <Link href="/refund-policy">refund policy</Link> says what happens then.
          </p>

          <h2>4. What we ask of you</h2>
          <p>
            Your resume and answers must be true, and they must be yours. Read the resume before you approve it, because
            that exact file goes to employers. If you connect Gmail, use only your own account.
          </p>
          <p>
            When you allow Gmail and approve your resume, you ask us to send applications in your name. We write them
            only from your resume and the answers you gave. AI can make mistakes, so tell us quickly if you see one. Every
            email we send is in your dashboard and in your Gmail Sent folder.
          </p>
          <p>
            Never give us your LinkedIn, Naukri or Google password. Job sites have their own rules, and you are
            responsible for following them when you apply there.
          </p>

          <h2>5. Replies</h2>
          <p>
            Replies to your applications go to a {brand.name} address made for that application. We save them in your
            dashboard and forward them to your account email. Check your spam folder and dashboard regularly, since we
            cannot promise that every forwarded email reaches your inbox.
          </p>

          <h2>6. Employers</h2>
          <p>
            We use an application address only if the job post gives it or its source is recorded. If you received an
            application and do not want more, reply and say so, or write to {mail}. We then stop sending to that address
            for all our customers.
          </p>

          <h2>7. Prices and payment</h2>
          <p>
            Prices are in Indian rupees and you pay once per plan. Payment is by UPI or through Razorpay, depending on
            what checkout offers. Your plan opens after the payment is confirmed. Cancellation and refunds follow our{' '}
            <Link href="/refund-policy">refund policy</Link>.
          </p>

          <h2>8. When we may stop</h2>
          <p>
            We may pause or end a plan if the details in it are false, if it is used to send anything other than genuine
            job applications, if too many emails come back, or if Google asks us to. If we stop for a reason that is not
            your doing, you can ask for the undelivered share of your fee.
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
