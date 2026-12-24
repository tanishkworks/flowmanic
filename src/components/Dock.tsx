'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type MouseEvent } from 'react';
import { isCareersMode } from '@/config/siteMode';
import { isActivePath } from './Nav';

const CAREERS_PAGES = [
  { href: '/audit', label: 'Free Audit' },
  { href: '/#plans', label: 'Plans' },
  { href: '/#tracker', label: 'Tracker' },
  { href: '/dashboard', label: 'Dashboard' },
];

const AGENCY_PAGES = [
  { href: '/services', label: 'Services' },
  { href: '/how-it-works', label: 'Process' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/contact', label: 'Contact' },
];

type Props = { systems: { slug: string; position: number }[] };

export default function Dock({ systems }: Props) {
  const pathname = usePathname() ?? '/';
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const footer = document.getElementById('site-footer');
    if (!footer) return;
    const io = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), {
      rootMargin: '0px 0px -8% 0px',
    });
    io.observe(footer);
    return () => io.disconnect();
  }, []);

  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/update-password') ||
    pathname.startsWith('/checkout')
  ) {
    return null;
  }

  const onServices = !isCareersMode() && pathname === '/services';
  const pages = isCareersMode() ? CAREERS_PAGES : AGENCY_PAGES;

  return (
    <nav className={hidden ? 'dock hide' : 'dock'} aria-label="Section shortcuts">
      {onServices
        ? systems.map((s) => (
            <a
              key={s.slug}
              href={`#${s.slug}`}
              onClick={(e: MouseEvent<HTMLAnchorElement>) => {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent<string>('hscroll:goto', { detail: s.slug }));
              }}
            >
              <span className="dock-pre">System </span>
              {String(s.position).padStart(2, '0')}
            </a>
          ))
        : pages.map((p) => (
            <Link key={p.href} href={p.href} className={isActivePath(pathname, p.href) ? 'active' : undefined}>
              {p.label}
            </Link>
          ))}
    </nav>
  );
}
