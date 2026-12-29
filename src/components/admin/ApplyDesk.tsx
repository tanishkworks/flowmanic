'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { post } from '@/components/portal/shared';
import { JOBS_PLAN } from '@/config/brand';
import type { DeskCustomer, DeskJob } from '@/lib/apply/desk';
import s from './rewrites.module.css';

const ANSWERS = [
  ['phone', 'Phone'],
  ['notice_period', 'Can start'],
  ['current_ctc', 'Salary now'],
  ['expected_ctc', 'Salary wanted'],
  ['linkedin', 'LinkedIn'],
  ['portfolio', 'Portfolio'],
] as const;

function JobRow({ job, onError }: { job: DeskJob; onError: (x: string) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function mark(action: 'applied' | 'left') {
    setBusy(true);
    onError('');
    const { error } = await post('/api/admin/desk', { id: job.id, action });
    if (error) onError(error);
    setBusy(false);
    router.refresh();
  }
  return (
    <tr>
      <td data-label="Job">
        <strong>{job.title}</strong>
        <small>
          {job.company}, {job.location}
        </small>
        <small>{job.reason}</small>
      </td>
      <td data-label="Do">
        <div className="adm-acts">
          {job.url ? (
            <a className="btn btn-black" href={job.url} target="_blank" rel="noopener noreferrer">
              Open post
            </a>
          ) : null}
          <button type="button" className="pt-btn-sm" disabled={busy} onClick={() => mark('applied')}>
            I applied
          </button>
          <button type="button" className="pt-btn-sm" disabled={busy} onClick={() => mark('left')}>
            Leave it to them
          </button>
        </div>
      </td>
    </tr>
  );
}

function Customer({ c }: { c: DeskCustomer }) {
  const [error, setError] = useState('');
  async function resume() {
    // Opened before waiting for the link, because phones block windows that open later
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    const res = await fetch('/api/admin/fulfillments/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.fulfillmentId, kind: 'resume' }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.url && win) win.location.href = data.url;
    else {
      win?.close();
      setError(data?.error || 'The resume did not open. Please try again.');
    }
  }
  const id = `desk-${c.campaignId}`;
  return (
    <section className="adm-sheet" aria-labelledby={id}>
      <header>
        <h2 id={id}>{c.name}</h2>
        <span className="status-pill is-soft">
          {c.done} of {JOBS_PLAN.applications} done
        </span>
      </header>
      <dl className={s.facts}>
        {[['Wants', c.roles.join(', ')], ['Cities', c.locations.join(', ')], ['Email', c.email], ...ANSWERS.map(([k, l]) => [l, c.answers[k] ?? ''])]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <button type="button" className="btn btn-ghost" style={{ margin: '16px 0' }} onClick={resume}>
        Open their resume
      </button>
      {error ? (
        <div className="notice-box is-err" role="alert">
          {error}
        </div>
      ) : null}
      {c.jobs.length ? (
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {c.jobs.map((j) => (
                <JobRow key={j.id} job={j} onError={setError} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="adm-empty">No jobs are waiting on their list. You can apply elsewhere and add it in Rewrites, under Applications.</p>
      )}
      {c.more ? <p className="adm-quiet">{c.more} more on their list. The best ones show first.</p> : null}
    </section>
  );
}

export default function ApplyDesk({ customers }: { customers: DeskCustomer[] }) {
  if (!customers.length) return <p className="adm-empty">Nobody to apply for right now. A customer shows here after they approve their resume and allow us to apply.</p>;
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {customers.map((c) => (
        <Customer key={c.campaignId} c={c} />
      ))}
    </div>
  );
}
