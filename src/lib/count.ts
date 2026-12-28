import { track } from '@vercel/analytics';
import type { Counted } from '@/lib/counts';

/** Adds one to today's number on our own server. Sends only the name of the thing counted. */
export function count(what: Counted): void {
  if (!what.startsWith('visit')) track(what);
  try {
    navigator.sendBeacon('/api/count', new Blob([JSON.stringify({ what })], { type: 'application/json' }));
  } catch {
    /* counting must never get in the visitor's way */
  }
}
