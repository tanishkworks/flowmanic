'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import type { ReadResult, ResumeReading } from '@/lib/apply/campaign';
import type { FulfillmentRow } from '@/lib/supabase/types';

/** Shows the exact text software gets from a resume, and the problems found in it. */
export default function Reads({ fulfillment: f, open = false }: { fulfillment: FulfillmentRow; open?: boolean }) {
  const [got, setGot] = useState<ResumeReading | null>(null);
  const [state, setState] = useState<'closed' | 'loading' | 'open' | 'failed'>(open ? 'loading' : 'closed');
  const [error, setError] = useState('');
  const id = useId();

  const load = useCallback(async () => {
    setState('loading');
    try {
      const res = await fetch(`/api/campaign/read/${f.id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setGot(data);
      setState('open');
    } catch (e) {
      setError((e instanceof Error && e.message) || 'The text did not load. Please try again.');
      setState('failed');
    }
  }, [f.id]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const notes = f.audit_notes;
  const flaws = (notes?.flaws ?? []).filter(Boolean);
  const part = (title: string, r: ReadResult | null, key: string) =>
    r ? (
      <section aria-labelledby={`${id}${key}`}>
        <h5 id={`${id}${key}`}>{title}</h5>
        {r.problems.length ? (
          <ul className="pt-flaws">
            {r.problems.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : null}
        {r.text ? (
          <pre tabIndex={0} aria-labelledby={`${id}${key}`}>
            {r.text}
          </pre>
        ) : null}
      </section>
    ) : null;

  return (
    <div className="pt-reads">
      <h4>What hiring software reads</h4>
      {flaws.length ? (
        <>
          <p>Problems we found in your resume:</p>
          <ul className="pt-flaws">
            {flaws.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      ) : null}
      {notes?.rewritten_bullet ? (
        <p>
          One of your lines, rewritten: <q>{notes.rewritten_bullet}</q>
        </p>
      ) : null}
      {state === 'open' && got ? (
        got.uploaded || got.rewritten ? (
          <div className="pt-reads-pair">
            {part(got.rewritten ? 'Before: the uploaded resume' : 'The uploaded resume', got.uploaded, 'a')}
            {part('After: the rewritten resume', got.rewritten, 'b')}
          </div>
        ) : (
          <p>There is no resume file to read yet.</p>
        )
      ) : (
        <>
          <p role="status">
            {state === 'failed' ? error : 'Software sees only the text in your file, not the layout. If something is missing or mixed up here, it is for them too.'}
          </p>
          <button type="button" className="btn btn-ghost" disabled={state === 'loading'} onClick={load}>
            {state === 'loading' ? 'Reading the file...' : state === 'failed' ? 'Try again' : 'Show the text'}
          </button>
        </>
      )}
    </div>
  );
}
