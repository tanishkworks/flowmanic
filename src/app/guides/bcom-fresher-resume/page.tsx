import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'B.Com Fresher Resume Example, Before and After',
  description:
    'A made-up B.Com fresher resume, rewritten line by line for an accounts assistant job, with the question behind each change. Copy the format for yours.',
  alternates: { canonical: '/guides/bcom-fresher-resume' },
};

export default function Page() {
  return (
    <div className="portal-page">
      <article className="wrap prose-block">
        <h1 className="h2">B.Com fresher resume example, before and after</h1>
        <p>
          Asha is a made-up student. She has one two-month internship and one Excel project, and she wants an accounts
          assistant job in Indore. Her old resume had both, but you couldn&rsquo;t tell what she did in either.
        </p>
        <h2>“Worked on billing”</h2>
        <p>We&rsquo;d ask: which software, and how many bills? She used Tally Prime and made about 20 invoices a day.</p>
        <p>
          <strong>New line:</strong> Made about 20 sales invoices a day in Tally Prime.
        </p>
        <h2>“Helped in GST work”</h2>
        <p>
          We&rsquo;d ask: what did you have open on the screen? It was GSTR-2B, the statement that shows the purchase
          bills suppliers have reported. She compared it with the bills in the office.
        </p>
        <p>
          <strong>New line:</strong> Matched purchase bills with GSTR-2B in Excel and reported missing bills to a senior.
        </p>
        <h2>“Expense tracker for hostel in Excel”</h2>
        <p>We&rsquo;d ask: how many people, and which Excel functions?</p>
        <p>
          <strong>New line:</strong> Tracked mess expenses for 45 students, using SUMIFS and pivot tables.
        </p>
        <h2>What we removed</h2>
        <ul>
          <li>The objective about a “reputed organisation”. Anyone could have written it.</li>
          <li>Skill dots. Excel ●●●●○ doesn&rsquo;t say what she can do in Excel. SUMIFS and pivot tables do.</li>
          <li>Father&rsquo;s name, hobbies and “Hardworking”.</li>
        </ul>
        <h2>The finished resume</h2>
        <pre style={{ whiteSpace: 'pre-wrap' }}>{`Asha Verma
Indore | email | phone

Summary
B.Com student at Example College, Indore, graduating in 2026. Made sales invoices in Tally Prime and matched GST purchase bills during a two-month accounts internship. Looking for an accounts assistant role in Indore.

Skills
Accounting: Tally Prime, GSTR-2B, Billing
Software: Excel, SUMIFS, Pivot tables, MS Word

Experience
Accounts Intern, Example Traders, Indore | June 2025 - July 2025
• Made about 20 sales invoices a day in Tally Prime.
• Matched purchase bills with GSTR-2B in Excel and reported missing bills to a senior.

Projects
Hostel mess expense tracker (Excel)
• Tracked mess expenses for 45 students, using SUMIFS and pivot tables.

Education
B.Com, Example College, Indore | 2023 - 2026
CGPA 7.4
Class 12, CBSE | 2023
81%`}</pre>
        <p>It fills half a page. That&rsquo;s fine for a fresher, and better than padding it.</p>
        <h2>No internship?</h2>
        <p>
          Use work you have really done: accounts for a family shop, the budget for a college event, or a Tally course
          where you made entries for a practice company. Say it was practice. An interviewer will ask, and an invented
          internship falls apart at the second question.
        </p>
        <h2>Do yours</h2>
        <ol>
          <li>Underline every “worked on”, “helped” and “responsible for”.</li>
          <li>Next to each, write what you made, what you used and how many. Skip a number you don&rsquo;t remember.</li>
          <li>Open three accounts assistant posts for your city. Add a word they share only if you have done it.</li>
          <li>
            Run the file through our <Link href="/resume-check">free resume check</Link> to see the text software reads.
            It isn&rsquo;t uploaded.
          </li>
        </ol>
        <p>
          If you can answer those questions yourself, you don&rsquo;t need to pay us. If you&rsquo;d rather we did it, the{' '}
          <Link href="/#plans">rewrite is ₹499</Link>.
        </p>
      </article>
    </div>
  );
}
