'use client';

import { useState } from 'react';
import type { AlertResult } from '@/lib/admin/connections';
import css from './connections.module.css';

export default function ConnectionTestAlert() {
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<AlertResult[]>([]);
  const [error, setError] = useState('');

  async function send() {
    setSending(true);
    setResults([]);
    setError('');
    const res = await fetch('/api/admin/connections/test-alert', { method: 'POST' }).catch(() => null);
    const out = (await res?.json().catch(() => null)) as { results?: AlertResult[]; error?: string } | null | undefined;
    if (res?.ok && out?.results) setResults(out.results);
    else setError(out?.error || 'We could not tell if the alert was sent. Look in your channels before you try again.');
    setSending(false);
  }

  return (
    <div className={css.test}>
      <div className="adm-acts">
        <button type="button" className="btn btn-black" onClick={send} disabled={sending}>
          {sending ? 'Sending' : 'Send a test alert'}
        </button>
        <p className="adm-quiet">Sends one message to each alert channel that is set up. Customers never get it.</p>
      </div>
      <div aria-live="polite">
        {error && <div className="notice-box">{error}</div>}
        {results.length > 0 && (
          <ul className="adm-list">
            {results.map((r) => (
              <li key={r.id}>
                <span>
                  <strong>{r.name}</strong>
                  <small>{r.text}</small>
                </span>
                <span className={`status-pill ${r.accepted ? 'is-blue' : 'is-warn'}`}>{r.accepted ? 'Accepted' : 'Not accepted'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
