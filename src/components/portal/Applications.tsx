'use client';

import { useMemo, useState } from 'react';
import type { MatchOutcome } from '@/lib/apply/types';
import Adzuna from './Adzuna';
import Empty from './Empty';
import Letter from './Letter';
import { fmtDate, fmtDateTime, post, statusLabel, type PortalApplication, isAdzuna } from './shared';
import type { PortalTools } from './tools';

const PAGE = 20;

const FILTERS: { key: string; label: string; test: (a: PortalApplication) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'waiting', label: 'No reply yet', test: (a) => a.outcome === 'none' && a.status !== 'failed' },
  { key: 'replied', label: 'Replied', test: (a) => a.outcome === 'replied' },
  { key: 'interview', label: 'Interview', test: (a) => a.outcome === 'interview' },
  { key: 'rejected', label: 'Not selected', test: (a) => a.outcome === 'rejected' },
  { key: 'back', label: 'Came back or not sent', test: (a) => a.outcome === 'bounced' || a.status === 'failed' },
];

interface Sent {
  to_email: string | null;
  subject: string | null;
  body: string | null;
  sent_at: string | null;
}

function Row({ a, tools }: { a: PortalApplication; tools: PortalTools }) {
  const [open, setOpen] = useState(false);
  const [mail, setMail] = useState<Sent | null>(null);
  const [error, setError] = useState('');
  const s = statusLabel(a);
  const setOutcome = (outcome: MatchOutcome, done: string, undo?: () => void) =>
    tools.act(`out-${a.id}`, () => post(`/api/campaign/matches/${a.id}`, { action: 'outcome', outcome }), done, { undo });
  const notBack = () => void setOutcome('none', `Undone. ${a.company} is marked as sent again.`);
  const canAnswer = a.channel !== 'log' && a.status !== 'failed' && a.outcome !== 'bounced';

  async function load() {
    setError('');
    try {
      const res = await fetch(`/api/campaign/matches/${a.id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMail(data);
    } catch (e) {
      setError(e instanceof Error && e.message && !(e instanceof TypeError) ? e.message : 'The email did not load. Check your internet and try again.');
    }
  }

  function toggle() {
    if (!open && a.channel === 'email' && !mail) void load();
    setOpen(!open);
  }

  return (
    <li className="pt-row" data-open={open || undefined}>
      <button type="button" className="pt-row-head" aria-expanded={open} aria-controls={`app-${a.id}`} onClick={toggle}>
        <span className="pt-row-name">
          <strong>{a.company}</strong>
          <span>{a.title}</span>
        </span>
        <span className="pt-row-via">{a.via}</span>
        <span className="pt-row-date">{a.date ? fmtDate(a.date) : ''}</span>
        <span className={`status-pill ${s.tone}`}>{s.text}</span>
      </button>
      {open ? (
        <div className="pt-row-body" id={`app-${a.id}`}>
          <div className="pt-row-side">
            {canAnswer ? (
              <div className="field">
                <label htmlFor={`out-${a.id}`}>What happened?</label>
                <select
                  id={`out-${a.id}`}
                  value={a.outcome}
                  disabled={tools.busy === `out-${a.id}`}
                  onChange={(e) => setOutcome(e.target.value as MatchOutcome, `Saved for ${a.company}.`)}
                >
                  <option value="none">No reply yet</option>
                  <option value="replied">They replied</option>
                  <option value="interview">Interview</option>
                  <option value="rejected">Not selected</option>
                </select>
              </div>
            ) : null}
            {canAnswer && a.channel === 'email' ? (
              <div>
                <button
                  type="button"
                  className="pt-btn-sm"
                  disabled={tools.busy === `out-${a.id}`}
                  onClick={() => setOutcome('bounced', `Marked as came back. We will not write to that address again.`, notBack)}
                >
                  This email came back
                </button>
                <p className="pt-hint pt-under">Press this if Gmail told you it was not delivered. We cannot see your inbox.</p>
              </div>
            ) : null}
            {a.outcome === 'bounced' ? (
              <div>
                <p>This address did not accept the email, so nobody read it. We will not write to it again.</p>
                <button type="button" className="pt-link" disabled={tools.busy === `out-${a.id}`} onClick={notBack}>
                  It did not come back
                </button>
              </div>
            ) : null}
            {a.status === 'failed' ? <p>This email could not be sent. The company did not receive it.</p> : null}
            <p className="pt-hint">
              {[a.location, a.via === 'Email' ? 'Sent by email' : a.via === 'Flowmanic' ? 'We applied for you' : 'You applied on the job site', a.date ? fmtDateTime(a.date) : ''].filter(Boolean).join('. ')}
            </p>
            {isAdzuna(a.source) ? <Adzuna /> : null}
            {a.url ? (
              <a className="pt-link" href={a.url} target="_blank" rel="noopener noreferrer">
                Open job post<span className="sr-only">, opens in a new tab</span>
              </a>
            ) : null}
          </div>
          {a.channel === 'email' ? (
            <div aria-live="polite">
              {error ? (
                <div className="notice-box is-err">
                  {error}{' '}
                  <button type="button" className="pt-link" onClick={load}>
                    Try again
                  </button>
                </div>
              ) : mail ? (
                <Letter to={mail.to_email} subject={mail.subject} body={mail.body} />
              ) : (
                <p className="pt-hint">Opening the email...</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export default function Applications({ rows, csvUrl, tools }: { rows: PortalApplication[]; csvUrl: string | null; tools: PortalTools }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, rows.filter(f.test).length])), [rows]);
  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    const test = FILTERS.find((f) => f.key === filter)!.test;
    return rows.filter((a) => test(a) && (!q || `${a.company} ${a.title} ${a.location}`.toLowerCase().includes(q)));
  }, [rows, search, filter]);

  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const at = Math.min(page, pages - 1);
  const slice = found.slice(at * PAGE, (at + 1) * PAGE);

  function turn(to: number) {
    setPage(to);
    const list = document.getElementById('app-list');
    list?.focus({ preventScroll: true });
    list?.scrollIntoView({ block: 'start' });
  }

  return (
    <section aria-labelledby="apps-h">
      <div className="pt-title pt-band">
        <h1 className="h2" id="apps-h">
          Your applications
        </h1>
        {csvUrl && rows.length ? (
          <a className="btn btn-ghost" href={csvUrl} download>
            Download my list
          </a>
        ) : null}
      </div>

      {rows.length ? (
        <>
          <div className="pt-find">
            <div className="field">
              <label htmlFor="app-q">Search</label>
              <input
                id="app-q"
                type="search"
                placeholder="Company, job title or city"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="app-f">Show</label>
              <select
                id="app-f"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                {FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({counts[f.key]})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="pt-count" role="status">
            {found.length ? `Showing ${at * PAGE + 1} to ${at * PAGE + slice.length} of ${found.length}` : 'Nothing matches. Try another word or choose All.'}
          </p>
          {slice.length ? (
            <ul className="pt-list" id="app-list" tabIndex={-1} aria-label="Applications">
              {slice.map((a) => (
                <Row key={a.id} a={a} tools={tools} />
              ))}
            </ul>
          ) : null}
          {pages > 1 ? (
            <nav className="pt-pages" aria-label="Pages of applications">
              <button type="button" className="btn btn-ghost" disabled={at === 0} onClick={() => turn(at - 1)}>
                Newer
              </button>
              <span>
                Page {at + 1} of {pages}
              </span>
              <button type="button" className="btn btn-ghost" disabled={at >= pages - 1} onClick={() => turn(at + 1)}>
                Older
              </button>
            </nav>
          ) : null}
        </>
      ) : (
        <Empty title="No applications yet">
          <p>Press “I applied” on a job link and it is saved here. If we send an email for you, it shows up here too, with the text we wrote.</p>
        </Empty>
      )}
    </section>
  );
}
