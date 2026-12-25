import type { Metadata } from 'next';
import ResumeCheck from '@/components/ResumeCheck';
import { isCheckoutOpen } from '@/lib/payments/adapter';

export const metadata: Metadata = {
  title: 'Free ATS Resume Checker With Score, No Sign-up',
  description:
    'Get a score out of 100, see your own resume marked up, and match it with any job post. Free, no sign-up, and your file never leaves your browser.',
  alternates: { canonical: '/resume-check' },
};

export const revalidate = 60;

const COVERS = [
  ['Can software read it', 'Columns, tables, text boxes, pictures, broken symbols, headers and file size.'],
  ['Can it find your details', 'Name, email, phone, city, headings, dates and links that vanish.'],
  ['Does it say what you did', 'Weak openings, missing numbers, long lines, spelling, private details and empty phrases.'],
  ['Does it fit the job', 'Paste a job post to see which of its skills you name and which are missing.'],
];

export default function ResumeCheckPage() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 14, maxWidth: '18ch' }}>
          Check your resume before an employer does
        </h1>
        <p className="lead" style={{ marginBottom: 36 }}>
          You get a score, the lines to fix marked on your own page, and a match with any job post. Free, in a few seconds,
          with no account.
        </p>
        <ResumeCheck checkoutOpen={isCheckoutOpen()} />
        <section className="check-covers" aria-labelledby="covers">
          <h2 id="covers">What we check</h2>
          <dl>
            {COVERS.map(([name, what]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p>
            No checker can tell you what a company&rsquo;s software thinks, because each one works differently and none of them
            share a score. Ours counts its own checks and shows you every one. The layout checks follow{' '}
            <a href="https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse" rel="noopener" target="_blank">
              what Greenhouse, a large hiring system, says it cannot read
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
