'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { accountsOpen, isCareersMode } from '@/config/siteMode';
import BrandMark from './BrandMark';

const CAREERS_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/#how', label: 'How it works' },
  { href: '/#plans', label: 'Prices' },
  { href: '/#faq', label: 'Questions' },
  ...(accountsOpen ? [{ href: '/dashboard', label: 'Dashboard' }] : []),
];

const AGENCY_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/services', label: 'Services' },
  { href: '/how-it-works', label: 'How It Works' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/integrations', label: 'Integrations' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
] as const;

const LINKS = isCareersMode() ? CAREERS_LINKS : AGENCY_LINKS;

export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href.startsWith('/#')) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function Nav() {
  const pathname = usePathname() ?? '/';
  const [scrolled, setScrolled] = useState(false);
  const [onStage, setOnStage] = useState(false);
  const [open, setOpen] = useState(false);
  const scrolledRef = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 60;
      if (next !== scrolledRef.current) {
        scrolledRef.current = next;
        setScrolled(next);
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // While the homepage 3D story is on screen the bar stays see-through
  useEffect(() => {
    const story = document.querySelector('.story');
    setOnStage(Boolean(story));
    if (!story) return;
    const io = new IntersectionObserver(([entry]) => setOnStage(entry.isIntersecting), { rootMargin: '-68px 0px 0px 0px' });
    io.observe(story);
    return () => io.disconnect();
  }, [pathname]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    if (open) window.__lenis?.stop();
    else window.__lenis?.start();
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const ctaHref = isCareersMode() ? '/resume-check' : '/contact';
  const ctaLabel = isCareersMode() ? 'Check my resume' : 'Book a Free Audit';

  return (
    <>
      <header className={`nav${scrolled ? ' scrolled' : ''}${onStage ? ' on-stage' : ''}`}>
        <div className="nav-inner">
          <Link className="brand" href="/" aria-label="Flowmanic home" onClick={() => setOpen(false)}>
            <BrandMark />
          </Link>
          <nav className="nav-primary" aria-label="Primary">
            <div className="nav-links">
              {LINKS.slice(1).map((l) => (
                <Link key={l.href} href={l.href} aria-current={isActivePath(pathname, l.href) ? 'page' : undefined}>
                  {l.label}
                </Link>
              ))}
            </div>
          </nav>
          <div className="nav-right">
            <Link className="btn btn-black nav-cta" href={ctaHref}>
              {ctaLabel}
            </Link>
            <button
              type="button"
              className="burger"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="menu"
              onClick={() => setOpen((o) => !o)}
            >
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>

      {/* Links such as /#plans stay on the same page, so the menu also has to close on the tap itself */}
      <div
        className="menu"
        id="menu"
        inert={!open}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false);
        }}
      >
        <ul>
          {LINKS.map((l, i) => (
            <li key={l.href}>
              <Link href={l.href} aria-current={isActivePath(pathname, l.href) ? 'page' : undefined}>
                {l.label} <span>{String(i + 1).padStart(2, '0')}</span>
              </Link>
            </li>
          ))}
          {isCareersMode() && accountsOpen ? (
            <li>
              <Link href="/login">
                Sign in
              </Link>
            </li>
          ) : null}
        </ul>
        <Link className="btn btn-black btn-lg" href={ctaHref}>
          {ctaLabel}
        </Link>
      </div>
    </>
  );
}
