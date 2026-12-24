import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/PageHero';
import { isCareersMode } from '@/config/siteMode';

// Next.js adds noindex to this page itself
export const metadata: Metadata = { title: 'Page not found', robots: null };

export default function NotFound() {
  if (isCareersMode()) {
    return (
      <div className="portal-page">
        <div className="wrap">
          <h1 className="h2">This page does not exist</h1>
          <p className="lead" style={{ marginBottom: 28 }}>
            The link may be old, or the address has a typing mistake.
          </p>
          <div className="btn-row">
            <Link className="btn btn-black" href="/">
              Go to the home page
            </Link>
            <Link className="btn btn-ghost" href="/resume-check">
              Check my resume free
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <PageHero top="Page" bottom="Not found" title="404: page not found" meta={['Error 404', 'This page does not exist']} size="tall" />
      <div className="nf-actions">
        <Link className="btn btn-black" href="/">
          Back to home
        </Link>
        <Link className="btn btn-ghost" href="/services">
          See what we automate
        </Link>
      </div>
    </>
  );
}
