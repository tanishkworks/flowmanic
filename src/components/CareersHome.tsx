import Link from 'next/link';
import SheetTilt from '@/components/SheetTilt';
import Film from '@/components/film/Film';
import type { LaunchPrice } from '@/lib/payments/launch';
import { applicationsOpen, brand, careersFaqs, formatInr, isPlanOpen, JOBS_PLAN, LAUNCH, mainPlan, planMap, trackerPreviewRows, type PlanConfig } from '@/config/brand';

/** Where every "check my resume" button on this page goes. */
const CHECK_HREF = '/resume-check';

interface CareersHomeProps {
  checkoutOpen: boolean;
  /** Today's price of the main plan, or null when it has one price or the buyers could not be counted. */
  launch: LaunchPrice | null;
}

const STATUS_LABEL: Record<string, string> = { interview: 'Interview', viewed: 'Viewed', applied: 'Applied' };

interface PlanProps extends CareersHomeProps {
  plan: PlanConfig;
}

function PlanBuy({ plan, checkoutOpen, launch }: PlanProps) {
  if (!isPlanOpen(plan)) return <p className="soon">Opening soon</p>;
  const free = plan.priceInr === 0;
  const first = plan.slug === LAUNCH.plan && (!launch || launch.left > 0);
  const price = plan.slug === LAUNCH.plan && launch ? launch.price : plan.priceInr;
  return (
    <div className="plan-buy">
      <p className="plan-price">
        <strong>{free ? 'Free' : formatInr(price)}</strong>
        {first ? (
          <span>
            For the first {LAUNCH.buyers} buyers, then {formatInr(LAUNCH.after)}.
            {launch ? ` ${launch.left} ${launch.left === 1 ? 'place' : 'places'} left.` : ''}
          </span>
        ) : null}
        <span>{plan.turnaround}</span>
      </p>
      {free || checkoutOpen ? (
        <Link className={plan === mainPlan ? 'btn btn-black' : 'btn btn-ghost'} href={free ? CHECK_HREF : `/checkout/${plan.slug}`}>
          {plan.ctaLabel}
        </Link>
      ) : (
        <p className="soon">Orders open soon</p>
      )}
    </div>
  );
}

/** Each plan is a sheet on the desk. The one we sell first is the big one under the clip. */
function PlanSheet({ plan, ...rest }: PlanProps) {
  const kind = plan === mainPlan ? 'main' : plan.applicationsTarget === 0 ? 'free' : 'soon';
  return (
    <li className={`plan plan--${kind}`}>
      {plan === mainPlan ? <img className="plan-clip" src="/film/clip.webp" alt="" width={380} height={440} loading="lazy" /> : null}
      <div className="plan-name">
        <h3>{plan.name}</h3>
        <p>{plan.tagline}</p>
      </div>
      <ul className="plan-gets">
        {plan.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <PlanBuy plan={plan} {...rest} />
    </li>
  );
}

export default function CareersHome({ checkoutOpen, launch }: CareersHomeProps) {
  return (
    <div className="home">
      <SheetTilt />
      <Film>
        <div className="beat">
          <div className="beat-copy">
            <h1>We rewrite your resume so hiring software can read it.</h1>
            <p>
              Many companies run resumes through software before a person opens them. Check yours free in a few seconds. If
              it needs work, we rewrite every line for the job or internship you want, whether it is your first or your tenth{applicationsOpen ? ', find openings that fit it and apply for you' : `, for ${formatInr(mainPlan.priceInr)}`}.
              {checkoutOpen ? '' : ' Orders open soon.'}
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
            <h2>Why a good resume gets missed</h2>
            <ul className="marks">
              <li>Two columns can be read straight across, so sentences get mixed up. The slip shows it.</li>
              <li>Skill bars and photos have no words in them. Software may see nothing there.</li>
              <li>“Worked on” and “helped” do not say what you did.</li>
            </ul>
          </div>
        </div>

        <div className="beat">
          <div className="beat-copy">
            <h2>The same job, rewritten</h2>
            <p>
              “Worked on backend APIs” becomes: Built 6 <mark>REST endpoints</mark> in <mark>Node.js</mark> and <mark>PostgreSQL</mark> serving 14,000
              requests a day, and cut p95 <mark>response time</mark> from 840 ms to 190 ms.
            </p>
            <p className="beat-note">
              Orange marks words a backend job post asks for. This example is made up. In yours, every number has to come
              from you.
            </p>
          </div>
        </div>

        <div className="beat">
          <div className="beat-copy">
            <h2>{applicationsOpen ? 'Then we find the jobs' : 'Next, we find the jobs'}</h2>
            {applicationsOpen ? null : <p className="beat-soon">This part is not open yet.</p>}
            <p>
              We search company career pages for open jobs that fit your role, city and experience. The ones
              with an orange tab fit. The rest we leave out.
            </p>
          </div>
        </div>

        <div className="beat">
          <div className="beat-copy">
            <h2>We apply for you</h2>
            {applicationsOpen ? null : <p className="beat-soon">This part is not open yet.</p>}
            <p>
              With your permission, a person sends up to {JOBS_PLAN.applications} applications with your new resume, for jobs or internships. The other openings
              stay on your list, with a link to each.
            </p>
            <p className="beat-note">Companies decide who they call. We cannot promise a reply or an interview.</p>
          </div>
        </div>
      </Film>

      <section className="section tracker-section" id="tracker">
        <div className="wrap tracker">
          <div>
            <h2 className="h2">Every application in one place</h2>
            <p className="lead">
              Your dashboard keeps a line for each job: the company, the role, the date and what happened next.
              {applicationsOpen ? '' : ' It opens together with job matching.'}
            </p>
          </div>
          <div className="tracker-page">
            <table>
              <caption>These companies are made up, to show you how it looks.</caption>
              <thead>
                <tr>
                  <th scope="col">Company and role</th>
                  <th scope="col">Date</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {trackerPreviewRows.map((row) => (
                  <tr key={row.company} className={row.status === 'interview' ? 'is-reply' : undefined}>
                    <td>
                      <strong>{row.company}</strong>
                      <span>{row.role}</span>
                    </td>
                    <td>{row.date}</td>
                    <td>
                      <b>{STATUS_LABEL[row.status]}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section plans" id="plans">
        <div className="wrap">
          <h2 className="h2">Prices</h2>
          <p className="lead">
            You pay once. Nothing renews.
          </p>
          <ul className="sheets">
            {[mainPlan, planMap.free_audit].map((plan) => (
              <PlanSheet key={plan.slug} plan={plan} checkoutOpen={checkoutOpen} launch={launch} />
            ))}
            {applicationsOpen ? null : (
              <li className="plan-row">
                <ul className="plan-later">
                  <PlanSheet plan={planMap.interview_bundle} checkoutOpen={checkoutOpen} launch={launch} />
                </ul>
              </li>
            )}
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
        <div className="wrap">
            <h2>Start with the free check</h2>
            <p>Pick your resume file. You get a score and two of your own lines rewritten. Sign in free to see every fix and compare it with any job post.</p>
            <Link className="btn btn-black btn-lg" href={CHECK_HREF}>
              Check my resume free
            </Link>
            <p className="last-help">
              Questions first? Write to <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>.
            </p>
        </div>
      </section>
    </div>
  );
}
