import Link from 'next/link';
import Story from '@/components/story/Story';
import { applicationsOpen, brand, careersFaqs, careersProof, formatInr, isPlanOpen, planMap, plans, trackerPreviewRows, type PlanConfig } from '@/config/brand';

/** Where every "check my resume" button on this page goes. */
const CHECK_HREF = '/resume-check';

interface CareersHomeProps {
  remainingSlots: number;
  slotCap: number;
  checkoutOpen: boolean;
}

function Still({ n }: { n: number }) {
  return (
    <picture className="beat-still">
      <source media="(max-width: 900px)" srcSet={`/story/${n}-phone.webp`} />
      <img src={`/story/${n}.webp`} alt="" loading="lazy" />
    </picture>
  );
}

const STATUS_LABEL: Record<string, string> = { interview: 'Interview', viewed: 'Viewed', applied: 'Applied' };

interface PlanProps {
  plan: PlanConfig;
  checkoutOpen: boolean;
}

function PlanBuy({ plan, checkoutOpen }: PlanProps) {
  if (!isPlanOpen(plan)) return <p className="soon">Opening soon</p>;
  const free = plan.priceInr === 0;
  return (
    <div className="plan-buy">
      <p className="plan-price">
        <strong>{free ? 'Free' : formatInr(plan.priceInr)}</strong>
        {plan.originalPriceInr ? <span>{formatInr(plan.originalPriceInr)} if bought separately</span> : null}
        <span>{plan.turnaround}</span>
      </p>
      {free || checkoutOpen ? (
        <Link className={plan.featured ? 'btn btn-black' : 'btn btn-ghost'} href={free ? CHECK_HREF : `/checkout/${plan.slug}`}>
          {plan.ctaLabel}
        </Link>
      ) : (
        <p className="soon">Orders open soon</p>
      )}
    </div>
  );
}

/** Each plan is the paper thing you get: a clipped note, a folded letter, or an envelope with a letter in it. */
function PlanObject({ plan, checkoutOpen }: PlanProps) {
  const name = (
    <div className="plan-name">
      <h3>{plan.name}</h3>
      <p>{plan.tagline}</p>
    </div>
  );
  const gets = (
    <ul className="plan-gets">
      {plan.features.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  );
  if (plan.featured) {
    return (
      <li className="plan plan--letter">
        <div className="fold fold-1">{name}</div>
        <div className="fold fold-2">{gets}</div>
        <div className="fold fold-3">
          <PlanBuy plan={plan} checkoutOpen={checkoutOpen} />
        </div>
      </li>
    );
  }
  if (plan.applicationsTarget === 0) {
    return (
      <li className="plan plan--note">
        <div className="note">
          <svg className="clip" viewBox="0 0 40 92" aria-hidden="true">
            <path d="M12 26v42a8 8 0 0 0 16 0V18a12 12 0 0 0-24 0v54a16 16 0 0 0 32 0V30" />
          </svg>
          {name}
          {gets}
          <PlanBuy plan={plan} checkoutOpen={checkoutOpen} />
        </div>
      </li>
    );
  }
  return (
    <li className="plan plan--post">
      <div className="post-back" aria-hidden="true" />
      <div className="post-letter">
        {name}
        {gets}
      </div>
      <div className="post-front">
        <PlanBuy plan={plan} checkoutOpen={checkoutOpen} />
      </div>
    </li>
  );
}

export default function CareersHome({ remainingSlots, slotCap, checkoutOpen }: CareersHomeProps) {
  return (
    <div className="home">
      <Story>
        <div className="beat">
          <div className="beat-copy">
            <h1>We rewrite your resume so hiring software can read it.</h1>
            <p>
              Many companies run resumes through software before a person opens them. Check yours free in a few seconds. If
              it needs work, we rewrite every line for the job you want, for {formatInr(planMap.resume_remake.priceInr)}.
            </p>
            <div className="btn-row">
              <Link className="btn btn-black btn-lg" href={CHECK_HREF}>
                Check my resume free
              </Link>
              <a className="btn btn-ghost btn-lg" href="#plans">
                See prices
              </a>
            </div>
          </div>
        </div>

        <div className="beat" id="how">
          <div className="beat-copy">
            <Still n={2} />
            <h2>Why a good resume gets missed</h2>
            <ul className="marks">
              <li>Two columns can be read straight across, so your sentences get mixed up.</li>
              <li>Skill bars, icons and photos have no words in them. Software may see nothing there.</li>
              <li>“Worked on” and “helped” do not say what you did.</li>
            </ul>
            <p className="beat-note">The slip shows the text software reads from this resume. The free check shows you yours.</p>
          </div>
        </div>

        <div className="beat">
          <div className="beat-copy">
            <Still n={3} />
            <h2>The same internship, rewritten</h2>
            <p className="was">
              <span className="sr-only">Before: </span>
              {careersProof.beforeBullet}
            </p>
            <p className="now">
              <span className="sr-only">After: </span>
              Built 6 <mark>REST endpoints</mark> in <mark>Node.js</mark> and <mark>PostgreSQL</mark> serving 14,000
              requests a day, and cut p95 <mark>response time</mark> from 840 ms to 190 ms.
            </p>
            <p className="beat-note">
              The highlighter marks words a backend job post asks for. We made this example up. In yours, every number has to
              come from you.
            </p>
          </div>
        </div>

        <div className="beat beat--long">
          <div className="beat-copy">
            <Still n={4} />
            <h2>{applicationsOpen ? 'Then we find the jobs' : 'Next, we find the jobs'}</h2>
            {applicationsOpen ? null : <p className="beat-soon">This part is not open yet.</p>}
            <p>
              We search company career pages for open jobs that fit your role, city and experience. The buildings with a
              flag are the matches. The rest we leave out.
            </p>
          </div>
        </div>

        <div className="beat beat--end">
          <div className="beat-copy">
            <Still n={5} />
            <h2>You press Apply</h2>
            {applicationsOpen ? null : <p className="beat-soon">This part is not open yet.</p>}
            <p>
              For each match you get the link and your answers, ready to paste. You open it, check it and press Apply.
            </p>
            <p className="beat-note">Companies decide who they call. We cannot promise a reply or an interview.</p>
          </div>
        </div>
      </Story>

      <section className="section tray-section" id="tracker">
        <div className="wrap tracker">
          <div>
            <h2 className="h2">Every application gets a card</h2>
            <p className="lead">
              Your dashboard keeps one for each job: the company, the role, the date and what happened next. These
              companies are made up to show you how it looks.{applicationsOpen ? '' : ' It opens together with job matching.'}
            </p>
          </div>
          <div className="tray">
            <div className="tray-in">
              <i className="tray-back" aria-hidden="true" />
              <i className="tray-side" aria-hidden="true" />
              <table role="table" className="cards">
                <caption className="sr-only">Sample application tracker</caption>
                <thead role="rowgroup">
                  <tr role="row" className="card card--head">
                    <th role="columnheader" scope="col">Company and role</th>
                    <th role="columnheader" scope="col">Date</th>
                    <th role="columnheader" scope="col">Status</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {trackerPreviewRows.map((row) => (
                    <tr role="row" key={row.company} className={row.status === 'interview' ? 'card is-reply' : 'card'}>
                      <td role="cell">
                        <strong>{row.company}</strong>
                        <span>{row.role}</span>
                      </td>
                      <td role="cell">{row.date}</td>
                      <td role="cell">
                        <b>{STATUS_LABEL[row.status]}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="tray-front">Sample cards</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section plans" id="plans">
        <div className="wrap">
          <h2 className="h2">Prices</h2>
          <p className="lead">
            You pay once. Nothing renews.
            {applicationsOpen ? ` ${remainingSlots} of ${slotCap} places for job matching are left this week.` : ''}
          </p>
          <ul className="desk">
            {plans.map((plan) => (
              <PlanObject key={plan.slug} plan={plan} checkoutOpen={checkoutOpen} />
            ))}
          </ul>
        </div>
      </section>

      <section className="section faq-section" id="faq">
        <div className="wrap faq-grid">
          <h2 className="h2">Questions</h2>
          <div className="faq">
            {careersFaqs.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="last">
        <div className="wrap last-grid">
          <div>
            <h2>Start with the free check</h2>
            <p>Pick your resume file and see the exact text hiring software reads from it. It takes seconds and you do not need an account.</p>
            <Link className="btn btn-black btn-lg" href={CHECK_HREF}>
              Check my resume free
            </Link>
            <p className="last-help">
              Questions first? Write to <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>.
            </p>
          </div>
          <img src="/story/closing.webp" alt="" loading="lazy" width={1200} height={900} />
        </div>
      </section>
    </div>
  );
}
