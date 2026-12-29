import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'ATS Score Above 90 but No Interview Calls? Read This',
  description:
    'A high ATS score comes from the website that gave it to you, not from the company you applied to. What to check instead when nobody calls you back.',
  alternates: { canonical: '/guides/high-ats-score-no-interview-calls' },
};

export default function Page() {
  return (
    <div className="portal-page">
      <article className="wrap prose-block">
        <h1 className="h2">ATS score above 90 but no interview calls</h1>
        <p>
          The score came from the website you uploaded your resume to. The company you applied to never sees it. Each
          checker makes up its own scoring, so the same resume can get 90 on one site and much less on another.
        </p>
        <p>Here is what we would check instead, in this order.</p>
        <h2>1. Can the text be read at all?</h2>
        <p>
          Open your PDF, select everything, and paste it into Notepad. Look for missing parts, mixed-up lines and strange
          symbols. This takes a minute and it is a yes or no question, unlike a score.
        </p>
        <h2>2. Does it use the words in that job post?</h2>
        <p>
          Take one post you applied to. Underline each skill it asks for. Now find each one in your resume. If the post
          says “MS Excel” and you wrote “computer skills”, change it. If you don&rsquo;t have the skill, leave it out.
        </p>
        <h2>3. Did you apply for jobs at your level?</h2>
        <p>
          Check the experience line in your last 20 applications. If most ask for more years than you have, no resume will fix that.
          Rewriting won&rsquo;t help you here, ours included.
        </p>
        <h2>4. Do your lines say what you did?</h2>
        <p>
          “Worked on a web app” leaves the reader guessing. “Built the login page and tested it with 30 classmates”
          doesn&rsquo;t. Use only numbers you can explain in an interview.
        </p>
        <p>
          Steps 1, 2 and 4 are in our <Link href="/resume-check">free resume check</Link>. Sign in free to see them all. It gives a score
          too, and the same warning applies: it counts only our own checks, and no company sees it. Use it to find what to
          fix.
        </p>
      </article>
    </div>
  );
}
