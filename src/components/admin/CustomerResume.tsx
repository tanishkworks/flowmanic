'use client';

import { useState } from 'react';

export default function CustomerResume({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/customers/resume', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.url) window.location.assign(out.url);
      else setError(out.error || 'The resume could not be opened. Please try again.');
    } catch {
      setError('We could not reach the site. Check your internet and try again.');
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="pt-btn-sm" onClick={download} disabled={busy}>
        {busy ? 'Getting the file' : 'Download resume'}
      </button>
      <div aria-live="polite">{error && <p className="notice-box is-err">{error}</p>}</div>
    </>
  );
}
