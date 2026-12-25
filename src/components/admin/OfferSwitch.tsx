'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

export default function OfferSwitch({ code, on }: { code: string; on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [said, setSaid] = useState<{ bad?: boolean; text: string } | null>(null);

  async function flip() {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch('/api/admin/coupons', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, active: !on }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) setSaid({ text: `${code} is now ${on ? 'off' : 'on'}.` });
      else setSaid({ bad: true, text: out.error || 'Nothing was changed. Please try again.' });
      refresh(() => router.refresh());
    } catch {
      setSaid({ bad: true, text: 'We could not reach the site. Refresh the page to see if the code changed.' });
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="pt-btn-sm" onClick={flip} disabled={busy || refreshing} aria-label={`Turn ${on ? 'off' : 'on'} ${code}`}>
        {on ? 'Turn off' : 'Turn on'}
      </button>
      <div aria-live="polite">{said && (said.bad ? <p className="notice-box is-err">{said.text}</p> : <span className="sr-only">{said.text}</span>)}</div>
    </>
  );
}
