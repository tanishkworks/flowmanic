'use client';

import { useState } from 'react';
import type { AdminCampaign, SystemCheck } from '@/lib/apply/campaign';
import type { ProfileRow } from '@/lib/supabase/types';
import { post, type MissingStep } from './shared';
import { usePortalTools, type PortalTools } from './tools';

const STATUS: Record<AdminCampaign['status'], { text: string; tone: string }> = {
  setup: { text: 'Setting up', tone: 'is-warn' },
  running: { text: 'Running', tone: 'is-blue' },
  paused: { text: 'Paused', tone: '' },
  stopped: { text: 'Stopped', tone: 'is-err' },
  done: { text: 'Finished', tone: 'is-soft' },
};
const GMAIL = { connected: 'Connected', reconnect: 'Must allow again', none: 'Not connected' };
const STEP: Record<MissingStep, string> = { preferences: 'jobs', resume: 'resume approval' };

function Control({ c, name, tools }: { c: AdminCampaign; name: string; tools: PortalTools }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const url = `/api/admin/campaigns/${c.id}`;
  const busy = tools.busy === c.id;

  if (c.status === 'done') return null;
  if (c.status === 'stopped') {
    return (
      <button type="button" className="pt-btn-sm" disabled={busy} onClick={() => tools.act(c.id, () => post(url, { action: 'restart' }), `${name} is on again.`)}>
        Restart<span className="sr-only"> {name}</span>
      </button>
    );
  }
  if (!open) {
    return (
      <button type="button" className="pt-btn-sm" onClick={() => setOpen(true)}>
        Stop<span className="sr-only"> {name}</span>
      </button>
    );
  }
  return (
    <form
      className="ad-stop"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await tools.act(c.id, () => post(url, { action: 'stop', reason }), `${name} is stopped.`)) setOpen(false);
      }}
    >
      <div className="field">
        <label htmlFor={`why-${c.id}`}>Reason (the customer sees it)</label>
        <input id={`why-${c.id}`} required maxLength={300} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="btn-row">
        <button type="submit" className="pt-btn-sm" disabled={busy}>
          Stop sending
        </button>
        <button type="button" className="pt-btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function ImportJobs({ tools, openJobs }: { tools: PortalTools; openJobs: number | null }) {
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<{ added: number; skipped: { line: number; reason: string }[] } | null>(null);

  async function send() {
    setResult(null);
    let out: typeof result = null;
    const ok = await tools.act(
      'import',
      async () => {
        const res = await post<NonNullable<typeof result>>('/api/admin/jobs/import', { csv });
        out = res.data;
        return res;
      },
      'Import finished.',
    );
    if (ok) {
      setResult(out);
      setCsv('');
    }
  }

  return (
    <div className="panel-box">
      <h3>Import jobs</h3>
      {openJobs === null ? null : (
        <p>
          <strong>{openJobs.toLocaleString('en-IN')}</strong> open {openJobs === 1 ? 'job' : 'jobs'} in the list we match from. Add more here if you have them.
        </p>
      )}
      <p>
        Columns: <code>title, company, location, email, url, source_note, description</code>. Each job needs a title, a company, and an
        email or a link. With an email, write in source_note where the company published it.
      </p>
      <div className="field">
        <label htmlFor="imp-file">Choose a CSV file</label>
        <input
          id="imp-file"
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setCsv(await f.text());
          }}
        />
      </div>
      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="imp-text">Or paste the rows, with the column names in the first line</label>
        <textarea id="imp-text" value={csv} spellCheck={false} onChange={(e) => setCsv(e.target.value)} />
      </div>
      <button type="button" className="btn btn-black" style={{ marginTop: 16 }} disabled={!csv.trim() || tools.busy === 'import'} onClick={send}>
        {tools.busy === 'import' ? 'Importing...' : 'Import these jobs'}
      </button>
      {result ? (
        <div className="ad-skipped" role="status">
          <p>
            {result.added} added, {result.skipped.length} left out.
          </p>
          <ul>
            {result.skipped.slice(0, 50).map((s) => (
              <li key={`${s.line}-${s.reason}`}>
                Line {s.line}: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default function Campaigns({ campaigns, openJobs, system, names }: { campaigns: AdminCampaign[] | null; openJobs: number | null; system: SystemCheck[]; names: Map<string, ProfileRow> }) {
  const tools = usePortalTools();
  const missing = system.filter((s) => !s.ready);
  return (
    <div>
      <div className="panel-box">
        <h3>Campaigns</h3>
        {!campaigns ? (
          <div className="notice-box is-err">The campaigns did not load. Check that the second database file (002) has been run, then reload.</div>
        ) : campaigns.length === 0 ? (
          <p>No campaigns yet. One is made for each paid plan that includes applying.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Jobs found</th>
                  <th>Applied</th>
                  <th>Came back</th>
                  <th>Replies</th>
                  <th>Gmail</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => {
                  const p = names.get(c.user_id);
                  const name = p?.full_name || p?.email || 'Customer';
                  return (
                    <tr key={c.id}>
                      <td data-label="Customer">
                        <strong>{name}</strong>
                        <small>{p?.email}</small>
                      </td>
                      <td data-label="Status">
                        <span className={`status-pill ${STATUS[c.status].tone}`}>{STATUS[c.status].text}</span>
                        {c.stop_reason ? <small>{c.stop_reason}</small> : null}
                        {c.status === 'setup' && c.missing.length ? <small>Waiting for {c.missing.map((m) => STEP[m]).join(', ')}</small> : null}
                      </td>
                      <td data-label="Jobs found">
                        {c.found} of {c.target}
                        <span className="ad-meter" aria-hidden="true">
                          <i style={{ width: `${Math.min(100, (c.found / Math.max(1, c.target)) * 100)}%` }} />
                        </span>
                      </td>
                      <td data-label="Applied">{c.sent}</td>
                      <td data-label="Came back">{c.bounced}</td>
                      <td data-label="Replies">{c.replied}</td>
                      <td data-label="Gmail">{c.gmail === 'reconnect' ? <span className="status-pill is-err">{GMAIL[c.gmail]}</span> : GMAIL[c.gmail]}</td>
                      <td data-label="Action">
                        <Control c={c} name={name} tools={tools} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel-box">
        <h3>System status</h3>
        <p style={{ marginBottom: 16 }}>
          {missing.length ? `${missing.length} of ${system.length} parts still need a setting. The names in brackets are what to add in your hosting settings.` : 'Every setting is filled in.'}
        </p>
        <ul className="ad-checks">
          {[...missing, ...system.filter((s) => s.ready)].map((s) => (
            <li key={s.name}>
              <strong>{s.name}</strong>
              <span className={`status-pill ${s.ready ? 'is-soft' : 'is-err'}`}>{s.ready ? 'Ready' : 'Missing'}</span>
              {s.ready ? null : (
                <p>
                  {s.effect} <code>({s.settings.join(', ')})</code>
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>

      <ImportJobs tools={tools} openJobs={openJobs} />

      <div className="pt-note" data-bad={tools.note?.bad || undefined} role="status" aria-live="polite">
        {tools.note ? (
          <div>
            <p>{tools.note.text}</p>
            <button type="button" onClick={tools.clear}>
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
