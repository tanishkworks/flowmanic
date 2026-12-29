import type { Metadata, Viewport } from 'next';
import { Archivo, Hanken_Grotesk, Inter } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import systems from '@/content/systems.json';
import CountVisit from '@/components/CountVisit';
import Cursor from '@/components/Cursor';
import Dock from '@/components/Dock';
import Footer from '@/components/Footer';
import Nav from '@/components/Nav';
import RevealObserver from '@/components/RevealObserver';
import SmoothScroll from '@/components/SmoothScroll';
import { applicationsOpen, brand, formatInr, mainPlan } from '@/config/brand';
import { isCareersMode } from '@/config/siteMode';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';
import './careers.css';

const display = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-display', display: 'swap', preload: false });
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap', preload: false });
const hanken = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-hanken', display: 'swap' });

export const metadata: Metadata = isCareersMode()
  ? {
      // iPhones turn numbers in the text into phone links, which breaks the page's start-up
      formatDetection: { telephone: false, date: false, address: false, email: false },
      metadataBase: new URL(brand.url),
      title: {
        default: applicationsOpen ? 'Resume, LinkedIn and Matched Jobs in India | Flowmanic' : `ATS Resume Rewrite in India, ${formatInr(mainPlan.priceInr)} | Flowmanic`,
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
        // Title and description come from each page, so a shared link shows its own page
        url: './',
      },
      twitter: {
        card: 'summary_large_image',
      },
      icons: {
        icon: '/icon.svg?v=2',
        apple: '/icon-careers.png?v=2',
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

export const viewport: Viewport = { themeColor: isCareersMode() ? '#d9d8d3' : '#ffffff', width: 'device-width', initialScale: 1 };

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
    <html lang="en" className={isCareersMode() ? hanken.variable : `${display.variable} ${sans.variable}`}>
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
        {isCareersMode() ? <CountVisit /> : null}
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
