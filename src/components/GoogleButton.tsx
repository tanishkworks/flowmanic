'use client';

import { useEffect, useRef } from 'react';
import { googleClientId } from '@/config/siteMode';
import { createClient } from '@/lib/supabase/client';

interface GoogleId {
  initialize(o: { client_id: string; nonce: string; callback: (r: { credential: string }) => void }): void;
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

/** Google's own button. It hands us a signed token that Supabase checks, so no Google secret is needed anywhere. */
export default function GoogleButton({ onDone, onError }: { onDone: () => void; onError: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const on = useRef({ onDone, onError });
  on.current = { onDone, onError };

  useEffect(() => {
    let gone = false;
    (async () => {
      // Google signs the hash into the token and Supabase compares it with the original, so a stolen token cannot be reused
      const nonce = crypto.randomUUID() + crypto.randomUUID();
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
      const hashed = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
      await loadGoogle();
      const id = window.google?.accounts.id;
      if (gone || !box.current || !id) return;
      id.initialize({
        client_id: googleClientId,
        nonce: hashed,
        callback: async ({ credential }) => {
          const res = await createClient()?.auth.signInWithIdToken({ provider: 'google', token: credential, nonce });
          if (!res || res.error) {
            console.error('[google]', res?.error?.message);
            on.current.onError('Google sign-in did not work. Try again, or use your email and password.');
          } else on.current.onDone();
        },
      });
      box.current.replaceChildren();
      id.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(400, box.current.clientWidth) });
    })().catch(() => {
      if (!gone) on.current.onError('The Google button could not load. Use your email and password below.');
    });
    return () => {
      gone = true;
    };
  }, []);

  return (
    <div className="auth-google">
      <div ref={box} />
      <p>or use your email</p>
    </div>
  );
}
