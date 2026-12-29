'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const LINKS = [
  { href: '/admin', label: 'Today', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
  { href: '/admin/orders', label: 'Orders', icon: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6' },
  { href: '/admin/rewrites', label: 'Rewrites', icon: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6' },
  { href: '/admin/apply', label: 'Apply for them', icon: 'M4 12l16-8-6 16-3-6zM11 14l9-10' },
  { href: '/admin/customers', label: 'Customers', icon: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
  { href: '/admin/offers', label: 'Offers', icon: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01' },
  { href: '/admin/jobs', label: 'Matched jobs', icon: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16' },
  { href: '/admin/connections', label: 'Connections', icon: 'M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4' },
];

export default function AdminNav({ badges }: { badges: Record<string, number> }) {
  const pathname = usePathname();
  const bar = useRef<HTMLElement>(null);
  // On a phone the bar scrolls sideways, so bring the open page into view
  useEffect(() => {
    const nav = bar.current;
    const here = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={bar} className="adm-nav" aria-label="Dashboard">
      {LINKS.map((l) => {
        const here = l.href === '/admin' ? pathname === l.href : pathname.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={here ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={l.icon} />
            </svg>
            <span>{l.label}</span>
            {badges[l.href] ? (
              <b>
                {badges[l.href]}
                <span className="sr-only"> waiting</span>
              </b>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
