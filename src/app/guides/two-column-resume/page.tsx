import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Is a Two-Column Resume ATS Friendly? We Tested One',
  description:
    'We made one fresher resume with two columns and read it with three free PDF readers. Two kept the order. One mixed the columns. See the actual text.',
  alternates: { canonical: '/guides/two-column-resume' },
};

export default function Page() {
  return (
    <div className="portal-page">
      <article className="wrap prose-block">
        <h1 className="h2">Is a two-column resume ATS friendly? We tested one</h1>
        <p>
          Sometimes. We made a fresher resume with a skills column on the left and projects on the right, saved it as a
          PDF, and read it with three free programs that pull text out of PDFs. Two of them, pdftotext and pypdf, kept
          each column together. The third, pdfplumber, went straight across the page.
        </p>
        <h2>What the third one read</h2>
        <pre style={{ whiteSpace: 'pre-wrap' }}>{`Skills • Worked on backend APIs for the college fest
Java • Helped team fix bugs in the web app
MySQL • Wrote SQL reports for the lab
Selenium • Tested login pages with Selenium
Git • Made posters for the coding club`}</pre>
        <p>
          Every skill is now stuck to a project it has nothing to do with. The “Skills” heading and a sentence about
          backend APIs are on the same line.
        </p>
        <h2>What this test does not prove</h2>
        <p>
          None of the three is a company&rsquo;s hiring software, and the resume was a made-up one. Companies don&rsquo;t
          say how their software reads a PDF, so you can&rsquo;t know which result you&rsquo;d get. One column gives the
          same order in all of them, so we use one column.
        </p>
        <h2>Fix it in Word</h2>
        <ol>
          <li>Open a blank document. Don&rsquo;t start from a template with a sidebar.</li>
          <li>Put your name, phone number and email at the top as normal text, not in the header.</li>
          <li>Go in this order: education, skills, projects or internships, then anything else.</li>
          <li>Write skills on one or two lines with commas between them. Remove skill bars and icons.</li>
          <li>Save as PDF. Open it, select all the text, and paste it into Notepad. If you can follow it there, the order is fine.</li>
        </ol>
        <p>
          Our <Link href="/resume-check">free resume check</Link> does the last step for you and points out a second
          column if it finds one. The file stays in your browser.
        </p>
      </article>
    </div>
  );
}
