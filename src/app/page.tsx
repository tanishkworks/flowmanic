import type { Metadata } from 'next';
import Link from 'next/link';
import CareersHome from '@/components/CareersHome';
import CtaBlock from '@/components/CtaBlock';
import PageHero from '@/components/PageHero';
import { Differentiators, FaqGrid, Pains, SectionHead, SystemRows } from '@/components/Sections';
import Stack from '@/components/Stack';
import StatementFill from '@/components/StatementFill';
import { applicationsOpen, brand, careersFaqs } from '@/config/brand';
import { isCareersMode } from '@/config/siteMode';
import { isCheckoutOpen } from '@/lib/payments/adapter';
import { launchPrice } from '@/lib/payments/launch';
import { getSystems } from '@/lib/repo';
import { createAdminSupabase } from '@/lib/supabase/server';

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  // Without this the shared address becomes /index on Vercel
  openGraph: { type: 'website', siteName: brand.name, locale: 'en_IN', url: '/' },
};

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': `${brand.url}/#faq`,
  mainEntity: careersFaqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
};

export default async function HomePage() {
  if (isCareersMode()) {
    const launch = applicationsOpen ? await launchPrice(createAdminSupabase()) : null;
    return (
      <>
        <CareersHome checkoutOpen={isCheckoutOpen()} launch={launch} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      </>
    );
  }

  const systems = await getSystems();
  return (
    <div className="is-home-page">
      <PageHero
        top="Agency"
        bottom="Autopilot"
        title="Flowmanic — AI & n8n Workflow Automation Agency | flowmanic.tech"
        meta={['Done-for-you AI automation', 'For marketing agencies only']}
        next="#statement"
      />

      <section className="statement" id="statement">
        <div className="wrap">
          <p className="label" data-reveal>
            [ Done-for-you AI automation ]
          </p>
          <StatementFill className="statement-text" text="Stop doing manually what AI can do in 30 seconds." />
          <div className="statement-foot" data-reveal>
            <p className="lead">
              Flowmanic builds AI-powered automation systems for marketing agencies — so your team stops drowning in
              reports, follow-ups, and onboarding chaos.
            </p>
            <div className="btn-row">
              <Link className="btn btn-black" href="/services">
                See What We Automate →
              </Link>
              <Link className="btn btn-ghost" href="/how-it-works">
                See How It Works ↗
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--flush-top" id="problem">
        <div className="wrap">
          <SectionHead label="The problem" title="Your Agency Is Bleeding Time On Work That Shouldn't Exist." />
          <Pains />
        </div>
      </section>

      <section className="section section--flush-top" id="solution">
        <div className="wrap">
          <SectionHead
            label="The solution"
            title="We Build The Systems. You Run The Agency."
            lead="Flowmanic designs, builds, and deploys custom AI automation systems tailored to how marketing agencies actually work."
          />
          <Differentiators />
        </div>
      </section>

      <section className="section section--flush-top" id="systems">
        <div className="wrap">
          <SectionHead
            label="What we automate"
            title="Five Systems That Put Your Agency On Autopilot."
            lead="Each one runs inside your own n8n, Make, or Zapier account and goes live within 14 days."
          />
          <SystemRows systems={systems} />
          <Link className="btn btn-black more-link" href="/services">
            Explore all five systems →
          </Link>
        </div>
      </section>

      <Stack />

      <section className="section section--flush-top" id="faq">
        <div className="wrap">
          <SectionHead
            label="Frequently asked questions"
            title="Common Questions About Flowmanic Automation."
            lead="Everything you need to know about how Flowmanic automates agency workflows, reporting, and client operations."
          />
          <FaqGrid />
        </div>
      </section>

      <CtaBlock />
    </div>
  );
}
