'use client';

import { useEffect } from 'react';
import { count } from '@/lib/count';

/** One visit = arriving from outside the site. Moving between our pages, or reloading one, is not a new visit. */
export default function CountVisit() {
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) return;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.type !== 'navigate') return;
    let from = '';
    try {
      from = document.referrer ? new URL(document.referrer).hostname : '';
    } catch {
      /* some apps send a referrer that is not a web address */
    }
    if (from === location.hostname) return;
    count('visit');
    if (/(^|\.)instagram\.com$/.test(from) || /\bInstagram\b/.test(navigator.userAgent)) count('visit_instagram');
  }, []);
  return null;
}
