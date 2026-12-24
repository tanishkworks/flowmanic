import type { Metadata, Viewport } from 'next';
import { Anek_Latin, Archivo, Inter } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import systems from '@/content/systems.json';
import Cursor from '@/components/Cursor';
import Dock from '@/components/Dock';
import Footer from '@/components/Footer';
import Nav from '@/components/Nav';
import RevealObserver from '@/components/RevealObserver';
import SmoothScroll from '@/components/SmoothScroll';
import { brand, careersFaqs, formatInr, planMap } from '@/config/brand';
import { isCareersMode } from '@/config/siteMode';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';
import './careers.css';

const display = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-display', display: 'swap', preload: false });
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap', preload: false });
const anek = Anek_Latin({ subsets: ['latin'], axes: ['wdth'], variable: '--font-anek', display: 'swap' });

export const metadata: Metadata = isCareersMode()
  ? {
      metadataBase: new URL(brand.url),
      title: {
        default: `ATS Resume Rewrite for Freshers in India, ${formatInr(planMap.resume_remake.priceInr)} | Flowmanic`,
        template: '%s | Flowmanic',
      },
      description: brand.description,
      applicationName: brand.name,
      keywords: [...brand.keywords],
      authors: [{ name: brand.name, url: brand.url }],
      creator: brand.name,
      publisher: brand.name,
      robots: {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          'max-video-preview': -1,
          'max-image-preview': 'large',
          'max-snippet': -1,
        },
      },
      openGraph: {
        type: 'website',
        siteName: brand.name,
        locale: 'en_IN',
        url: brand.url,
        title: `ATS Resume Rewrite for Freshers in India, ${formatInr(planMap.resume_remake.priceInr)} | Flowmanic`,
        description: brand.description,
      },
      twitter: {
        card: 'summary_large_image',
        title: `ATS Resume Rewrite for Freshers in India, ${formatInr(planMap.resume_remake.priceInr)} | Flowmanic`,
        description: brand.description,
      },
      icons: {
        icon: '/icon.svg',
        apple: '/icon-careers.png',
      },
    }
  : {
      metadataBase: new URL('https://flowmanic.tech'),
      title: { default: 'Flowmanic — AI & n8n Workflow Automation Agency | flowmanic.tech', template: '%s | Flowmanic' },
      description:
        'Flowmanic (flowmanic.tech) is a custom AI and n8n workflow automation agency. We help marketing and digital agencies automate client reporting, lead follow-ups, and content repurposing.',
      applicationName: 'Flowmanic',
      icons: {
        icon: '/icon.svg',
        apple: '/logo.png',
      },
    };

export const viewport: Viewport = { themeColor: isCareersMode() ? '#ffb71b' : '#ffffff', width: 'device-width', initialScale: 1 };

const jsonLdGraph = isCareersMode()
  ? {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${brand.url}/#organization`,
          name: brand.name,
          url: `${brand.url}/`,
          logo: `${brand.url}/icon-careers.png`,
          email: brand.supportEmail,
          address: { '@type': 'PostalAddress', addressCountry: 'IN' },
          sameAs: [brand.linkedinUrl].filter(Boolean),
        },
        {
          '@type': 'WebSite',
          '@id': `${brand.url}/#website`,
          url: `${brand.url}/`,
          name: brand.name,
          publisher: { '@id': `${brand.url}/#organization` },
        },
        {
          '@type': 'FAQPage',
          '@id': `${brand.url}/#faq`,
          mainEntity: careersFaqs.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        },
      ],
    }
  : {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': ['Organization', 'ProfessionalService'],
          '@id': 'https://flowmanic.tech/#organization',
          name: 'Flowmanic',
          url: 'https://flowmanic.tech/',
          logo: 'https://flowmanic.tech/logo.png',
          email: 'hello@flowmanic.tech',
        },
      ],
    };

export default function RootLayout({ children }: { children: ReactNode }) {
  const dockSystems = systems.map((s) => ({ slug: s.slug, position: s.position }));
  return (
    <html lang="en" className={isCareersMode() ? anek.variable : `${display.variable} ${sans.variable}`}>
      <body className={isCareersMode() ? 'careers' : undefined}>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {isCareersMode() ? null : <Cursor />}
        <Nav />
        <main id="main">{children}</main>
        <Footer />
        {isCareersMode() ? null : <Dock systems={dockSystems} />}
        <SmoothScroll />
        <RevealObserver />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdGraph) }} />
        <Analytics />
        <SpeedInsights />
        {process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ? (
          <Script
            src="https://plausible.io/js/script.js"
            data-domain={process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN}
            strategy="lazyOnload"
          />
        ) : null}
      </body>
    </html>
  );
}
