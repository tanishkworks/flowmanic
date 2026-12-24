import type { Metadata } from 'next';
import Link from 'next/link';
import ContactForm from '@/components/ContactForm';
import PageHero from '@/components/PageHero';
import { brand, hasWhatsapp, whatsappUrl } from '@/config/brand';
import { accountsOpen, isCareersMode } from '@/config/siteMode';
import { site } from '@/lib/site';

export const metadata: Metadata = isCareersMode()
  ? {
      title: 'Contact & Support',
      alternates: { canonical: '/contact' },
      description: `Reach ${brand.name} support for resume audits, order updates, or billing help.`,
    }
  : {
      title: 'Contact — Request a Free Automation Audit',
      description: 'Tell us what your team does manually every week.',
    };

export default function ContactPage() {
  if (isCareersMode()) {
    return (
      <div className="portal-page">
        <div className="wrap">
          <h1 className="h2" style={{ marginBottom: 18, maxWidth: '18ch' }}>
            Contact us
          </h1>
          <p className="lead" style={{ marginBottom: 48 }}>
            Questions about the resume rewrite or an order you have placed.
          </p>

          <div className="proof-compare">
            {hasWhatsapp ? (
            <div className="panel-box">
              <h3>WhatsApp</h3>
              <p style={{ color: 'var(--body)', marginBottom: 22 }}>
                Quickest for changes to your draft or a question about a payment.
              </p>
              <a
                className="btn btn-black"
                href={whatsappUrl('Hi Flowmanic, I need help with my resume / job application order.')}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open WhatsApp
              </a>
            </div>
            ) : null}
            <div className="panel-box">
              <h3>Email</h3>
              <p style={{ color: 'var(--body)', marginBottom: 22 }}>
                For receipts, refunds or deleting your account. Include your order ID if you have one.
              </p>
              <a className="btn btn-ghost" href={`mailto:${brand.supportEmail}`}>
                {brand.supportEmail}
              </a>
            </div>
          </div>

          <div style={{ marginTop: 32, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link className="btn btn-black" href="/resume-check">
              Check my resume free
            </Link>
            {accountsOpen ? (
              <Link className="btn btn-ghost" href="/dashboard">
                Open my dashboard
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHero
        top="Book Your"
        bottom="Audit"
        title="Book a Free Automation Audit"
        size="tall"
        meta={['20 minutes · Zero obligation', 'No hard pitch']}
        next="#form"
      />
      <section className="section" id="form">
        <div className="wrap contact-grid">
          <ContactForm interests={[]} email={site.email} />
          <aside className="contact-aside">
            <p className="label">[ What happens next ]</p>
            <ol className="next-steps">
              <li><span>01</span><div>We read your workflow before we reply.</div></li>
              <li><span>02</span><div>We send a reply within one business day.</div></li>
              <li><span>03</span><div>20-minute call focused on one real bottleneck.</div></li>
            </ol>
            <div className="contact-meta">
              <a href={`mailto:${site.email}`}>{site.email}</a>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
