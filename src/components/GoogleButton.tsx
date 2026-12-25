'use client';

import { useEffect, useRef } from 'react';
import { googleClientId } from '@/config/siteMode';

interface GoogleId {
  initialize(o: { client_id: string; nonce: string; ux_mode: 'redirect'; login_uri: string }): void;
  renderButton(el: HTMLElement, o: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const SRC = 'https://accounts.google.com/gsi/client';
let script: Promise<void> | null = null;

function loadGoogle(): Promise<void> {
  script ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      s.remove();
      reject(new Error('blocked'));
    };
    document.head.append(s);
  });
  return script;
}

/**
 * Google's own button, in the same tab, because phones often block pop-up windows. Google sends the visitor to
 * /auth/google with a signed token that Supabase checks, so no Google secret is needed anywhere.
 */
export default function GoogleButton({ next, onError }: { next: string; onError: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    (async () => {
      const [res] = await Promise.all([fetch(`/auth/google?next=${encodeURIComponent(next)}`, { cache: 'no-store' }), loadGoogle()]);
      if (!res.ok) throw new Error('no nonce');
      const { nonce } = (await res.json()) as { nonce: string };
      const id = window.google?.accounts.id;
      if (gone || !box.current || !id) return;
      id.initialize({ client_id: googleClientId, nonce, ux_mode: 'redirect', login_uri: `${window.location.origin}/auth/google` });
      box.current.replaceChildren();
      id.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(400, box.current.clientWidth) });
    })().catch(() => {
      if (!gone) onError('The Google button could not load. Use your email and password below.');
    });
    return () => {
      gone = true;
    };
  }, [next, onError]);

  return (
    <div className="auth-google">
      <div ref={box} />
      <p>or use your email</p>
    </div>
  );
}
