import type { Metadata } from 'next';
import AuditClient from '@/components/AuditClient';

export const metadata: Metadata = {
  title: 'Free Resume Check: See What an ATS Reads',
  description: 'Upload your resume and see the exact text hiring software reads, your three biggest problems and one bullet point rewritten, within 24 hours.',
  alternates: { canonical: '/audit' },
};

export default function AuditPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 14, maxWidth: '18ch' }}>
          Get your resume checked, free
        </h1>
        <p className="lead" style={{ marginBottom: 42 }}>
          Upload it here. Within 24 hours you get a one-page report on what hiring software can and cannot read.
        </p>
        <AuditClient />
      </div>
    </div>
  );
}
