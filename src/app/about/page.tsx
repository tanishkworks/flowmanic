import type { Metadata } from 'next';
import { AboutNarrative } from '@/components/AboutNarrative';
import CtaBlock from '@/components/CtaBlock';
import PageHero from '@/components/PageHero';
import { Differentiators, SectionHead, WhyGrid } from '@/components/Sections';
import { applicationsOpen, brand } from '@/config/brand';
import { isCareersMode } from '@/config/siteMode';

export const revalidate = 86400;

const agencyMetadata: Metadata = {
  title: 'About Us — Mission, Story & Digital Architecture | Flowmanic',
  description:
    'Flowmanic (flowmanic.tech) is a specialized AI & n8n automation agency. Discover our story, mission, and how we engineer autonomous agency systems.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'About Us — Mission & Digital Architecture | Flowmanic',
    description:
      'Flowmanic (flowmanic.tech) is an AI & n8n automation agency engineering custom workflow systems for marketing agencies worldwide.',
    url: 'https://flowmanic.tech/about',
  },
};

export const metadata: Metadata = isCareersMode()
  ? {
      title: 'About us',
      description: `What ${brand.name} does for people looking for a job in India, how it works and what it will not do.`,
      alternates: { canonical: '/about' },
    }
  : agencyMetadata;

function CareersAbout() {
  return (
    <div className="portal-page">
      <div className="wrap">
        <h1 className="h2" style={{ marginBottom: 36, maxWidth: 'none' }}>
          About {brand.name}
        </h1>
        <div className="prose-block">
          <p>
            {brand.name} rewrites resumes for people in India, from a first job to a senior one, so hiring software can read
            the file and it says what you did. We are not a recruiter or a placement agency. {applicationsOpen
              ? 'We also write your LinkedIn headline and About, list openings that fit you for 30 days, and apply to some of them for you if you allow it.'
              : 'Later we plan to add a list of open jobs that fit your resume; that part is not open.'}
          </p>

          <h2>How it works</h2>
          <p>
            Start with the free resume check. It scores your file, marks the lines to fix and compares it with a job post. You can fix it yourself, or we rewrite the whole resume for one role within {brand.remakeTurnaroundHours} hours of your payment being confirmed. AI helps us write it.
          </p>

          <h2>What we will not do</h2>
          <p>
            We do not ask for your passwords, read your Gmail, guess a company&apos;s email address or write anything about
            you that is not true. We do not promise interviews, because employers decide who they call.
          </p>

          <h2>Talk to us</h2>
          <p>
            Email <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a> or use the{' '}
            <a href="/contact">contact page</a>. Prices are on the <a href="/#plans">home page</a>.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function AboutPage() {
  if (isCareersMode()) return <CareersAbout />;
  return (
    <>
      <PageHero
        top="Autonomous"
        bottom="Execution"
        title="Flowmanic Was Never Meant To Be Ordinary."
        meta={['Remote & Autonomous', 'Serving agencies globally']}
        size="tall"
        next="#story"
      />

      {/* Narrative & Story Blocks (Chapters 01.01, 01.02, 01.03) */}
      <AboutNarrative />

      {/* Why Flowmanic Grid */}
      <section className="section section--flush-top" id="why">
        <div className="wrap">
          <SectionHead
            label="Why Flowmanic"
            title="We're Not a Software Tool. We're Your Automation Team."
            lead="No fragile Zapier chains or generic templates. We build custom production-ready systems tailored to how your agency works."
          />
          <WhyGrid />
        </div>
      </section>

      {/* How We Work */}
      <section className="section section--flush-top" id="how">
        <div className="wrap">
          <SectionHead
            label="How we work"
            title="We Build The Systems. You Run The Agency."
            lead="Flowmanic designs, builds, and deploys custom AI automation systems tailored to how marketing agencies actually work. Not generic templates — systems built around your exact workflows."
          />
          <Differentiators />
        </div>
      </section>

      <CtaBlock />
    </>
  );
}
