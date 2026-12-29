'use client';

import { useEffect, useState } from 'react';
import { JOBS_PLAN } from '@/config/brand';
import type { Fit } from '@/lib/jobs/fit';

/** Says how many open jobs fit right now, so nobody pays for matched jobs we do not have. */
export default function JobFit({ role, places, level }: { role: string; places: string; level: string }) {
  const [fit, setFit] = useState<Fit | null>(null);
  const [failed, setFailed] = useState(false);
  const ready = role.trim().length > 2 && !!level;

  useEffect(() => {
    setFit(null);
    setFailed(false);
    if (!ready) return;
    const stop = new AbortController();
    // Waits until they stop typing
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/jobs/fit', { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, places, level }) });
        if (!res.ok) throw new Error();
        setFit((await res.json()) as Fit);
      } catch {
        if (!stop.signal.aborted) setFailed(true);
      }
    }, 900);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [role, places, level, ready]);

  if (!ready) return null;
  const few = fit && fit.count < JOBS_PLAN.promisedJobs;
  return (
    <div className="field full" role="status">
      <div className="notice-box is-blue">
        {failed ? (
          'We could not count the open jobs for you just now. You can still order.'
        ) : !fit ? (
          'Counting the open jobs that fit you...'
        ) : (
          <>
            <strong>
              {fit.count ? `${fit.count} open ${fit.count === 1 ? 'job fits' : 'jobs fit'} you today.` : 'No open job fits you today.'}
            </strong>{' '}
            {few
              ? `That is few. We read career pages of about 150 companies, mostly tech, sales and finance in big cities. If the jobs are your main reason to buy, try more roles or cities first, or do not buy this. Fewer than ${JOBS_PLAN.promisedJobs} in ${JOBS_PLAN.days} days gets you a second rewrite free.`
              : `You get up to ${JOBS_PLAN.perDay} a day, and new ones as companies post them.`}
            {fit.examples.length ? ` For example: ${fit.examples.map((x) => `${x.title} at ${x.company}`).join('; ')}.` : ''}
          </>
        )}
      </div>
    </div>
  );
}
