import type { Metadata } from 'next';
import ResumeCheck from '@/components/ResumeCheck';
import { isCheckoutOpen } from '@/lib/payments/adapter';

export const metadata: Metadata = {
  title: 'Free Resume Check: See What an ATS Reads',
  description:
    'See the text hiring software finds in your resume, in seconds. Free, no sign-up, and your file never leaves your browser. For freshers in India.',
  alternates: { canonical: '/resume-check' },
};

export const revalidate = 60;

export default function ResumeCheckPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 14, maxWidth: '18ch' }}>
          See what hiring software reads in your resume
        </h1>
        <p className="lead" style={{ marginBottom: 36 }}>
          Free, takes a few seconds, no account. We don&rsquo;t give you an ATS score, because every company&rsquo;s
          software works differently. We show you the actual text and what to fix.
        </p>
        <ResumeCheck checkoutOpen={isCheckoutOpen()} />
      </div>
    </div>
  );
}
