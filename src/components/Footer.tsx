import Link from 'next/link';
import systems from '@/content/systems.json';
import { brand, hasWhatsapp, whatsappUrl } from '@/config/brand';
import { accountsOpen, isCareersMode } from '@/config/siteMode';
import { site } from '@/lib/site';
import BrandMark from './BrandMark';

export default function Footer() {
  const year = Math.max(2026, new Date().getFullYear());

  if (isCareersMode()) {
    return (
      <footer className="footer" id="site-footer">
        <div className="wrap footer-grid">
          <div className="footer-about">
            <Link className="brand" href="/" aria-label="Flowmanic home">
              <BrandMark />
            </Link>
            <p>{brand.shortTagline}</p>
            <div className="socials">
              {brand.linkedinUrl ? (
                <a href={brand.linkedinUrl} target="_blank" rel="noopener noreferrer">
                  LinkedIn
                </a>
              ) : null}
              {hasWhatsapp ? (
                <a href={whatsappUrl('Hi Flowmanic, I have a question about my resume.')} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              ) : null}
            </div>
          </div>

          <nav aria-label="Services">
            <h4>Services</h4>
            <ul className="f-links">
              <li><Link href="/resume-check">Free resume check</Link></li>
              <li><Link href="/#how">How it works</Link></li>
              <li><Link href="/guides/two-column-resume">Two-column resumes, tested</Link></li>
              <li><Link href="/guides/high-ats-score-no-interview-calls">High score, no calls?</Link></li>
              <li><Link href="/guides/bcom-fresher-resume">B.Com resume example</Link></li>
              <li><Link href="/#plans">Prices</Link></li>
              {accountsOpen ? (
                <>
                  <li><Link href="/dashboard">Dashboard</Link></li>
                  <li><Link href="/login">Sign in</Link></li>
                </>
              ) : null}
            </ul>
          </nav>

          <nav aria-label="Policies">
            <h4>Policies</h4>
            <ul className="f-links">
              <li><Link href="/privacy">Privacy</Link></li>
              <li><Link href="/terms">Terms</Link></li>
              <li><Link href="/refund-policy">Refunds</Link></li>
              <li><Link href="/shipping-policy">Delivery</Link></li>
            </ul>
          </nav>

          <div>
            <h4>Help</h4>
            <ul className="f-links">
              <li><a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></li>
              <li><Link href="/contact">Contact us</Link></li>
              <li><Link href="/about">About us</Link></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {year} {brand.name}</span>
          <span>Made for job seekers in India</span>
        </div>
      </footer>
    );
  }

  return (
    <footer className="footer" id="site-footer">
      <div className="wrap footer-grid">
        <div className="footer-about">
          <Link className="brand" href="/" aria-label="Flowmanic home">
            <BrandMark />
          </Link>
          <p>
            {site.tagline}
            <br />
            {site.location}
          </p>
          <div className="socials">
            {site.linkedinUrl ? (
              <a href={site.linkedinUrl} target="_blank" rel="noopener noreferrer">
                LinkedIn ↗
              </a>
            ) : null}
            {site.xUrl ? (
              <a href={site.xUrl} target="_blank" rel="noopener noreferrer">
                X / Twitter ↗
              </a>
            ) : null}
          </div>
        </div>
        <nav aria-label="Footer">
          <h4>Navigation</h4>
          <ul className="f-links">
            <li><Link href="/">Home</Link></li>
            <li><Link href="/services">Services</Link></li>
            <li><Link href="/how-it-works">How It Works</Link></li>
            <li><Link href="/pricing">Pricing</Link></li>
            <li><Link href="/integrations">Integrations</Link></li>
            <li><Link href="/about">About</Link></li>
            <li><Link href="/contact">Contact</Link></li>
          </ul>
        </nav>
        <div>
          <h4>Systems</h4>
          <ul className="f-links">
            {systems.map((s) => (
              <li key={s.slug}>
                <Link href={`/services/${s.slug}`}>{s.shortName}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4>Contact</h4>
          <div className="f-contact">
            <a className="f-mail" href={`mailto:${site.email}`}>
              {site.email}
            </a>
            <Link className="btn btn-black" href="/contact">
              Book a Call →
            </Link>
            <p className="f-note">Still scrolling? Your team is probably still pasting numbers into a report. Let&apos;s fix that.</p>
          </div>
        </div>
      </div>
      <div className="footer-word" aria-hidden="true">
        FLOWMANIC
      </div>
      <div className="footer-bottom">
        <span>© {year} Flowmanic (flowmanic.tech) | <a href="mailto:hello@flowmanic.tech" style={{ color: 'inherit', textDecoration: 'underline' }}>hello@flowmanic.tech</a></span>
        <span>{site.location}</span>
      </div>
    </footer>
  );
}
