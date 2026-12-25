'use client';

import { useState } from 'react';
import { Result, useSave } from './RewriteSave';
import type { Job } from './RewriteTypes';
import s from './rewrites.module.css';

/** Only for plans that include applying: the count, the Google Sheet and applications sent by hand. */
export default function RewriteApplying({ job }: { job: Job }) {
  const details = useSave(job.id);
  const adding = useSave(job.id);
  const [saved, setSaved] = useState({ count: String(job.applied), sheet: job.sheet });
  const [count, setCount] = useState(saved.count);
  const [sheet, setSheet] = useState(saved.sheet);
  const [lines, setLines] = useState('');
  const dirty = count !== saved.count || sheet.trim() !== saved.sheet;

  return (
    <section className={`adm-sheet ${s.step}`}>
      <h2>Applications</h2>
      <form
        className={s.form}
        onSubmit={async (e) => {
          e.preventDefault();
          // Only what changed is sent, so an old count on this screen cannot replace a newer one
          const body = {
            ...(count !== saved.count ? { applications_completed: count.trim() ? Number(count) : null } : {}),
            ...(sheet.trim() !== saved.sheet ? { live_tracker_url: sheet } : {}),
          };
          const out = await details.run(
            () => details.send<{ saved: { applications_completed?: number; live_tracker_url?: string | null } }>('update', body),
            () => ({ text: 'Saved. The customer can see this now.' }),
          );
          if (!out) return;
          const next = {
            count: out.saved.applications_completed === undefined ? saved.count : String(out.saved.applications_completed),
            sheet: out.saved.live_tracker_url === undefined ? saved.sheet : (out.saved.live_tracker_url ?? ''),
          };
          setSaved(next);
          setCount(next.count);
          setSheet(next.sheet);
        }}
      >
        <div className="field">
          <label htmlFor="ap-count">Applications sent so far</label>
          <input id="ap-count" type="number" min={0} max={10000} step={1} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ap-sheet">Google Sheet link</label>
          <input id="ap-sheet" type="url" placeholder="https://docs.google.com/spreadsheets/..." value={sheet} onChange={(e) => setSheet(e.target.value)} />
        </div>
        <div className="adm-acts">
          <button type="submit" className="btn btn-black" disabled={details.busy || !dirty}>
            {details.busy ? 'Saving...' : 'Save'}
          </button>
          <span className={s.state}>{dirty ? 'Not saved yet' : ''}</span>
        </div>
        <Result said={details.said} />
      </form>
      <form
        className={s.form}
        onSubmit={async (e) => {
          e.preventDefault();
          const out = await adding.run(
            () => adding.send<{ added: number; total: number | null }>('applications', { lines }),
            (r) =>
              r.total === null
                ? { text: `${r.added} added to the customer's list, but the count above did not change. Do not add them again. Correct the count yourself.`, bad: true }
                : { text: `${r.added} added. The count is now ${r.total}.` },
          );
          if (!out) return;
          setLines('');
          if (out.total === null) return;
          const total = String(out.total);
          setSaved((x) => ({ ...x, count: total }));
          setCount(total);
        }}
      >
        <div className="field">
          <label htmlFor="ap-lines">Add applications you sent, one on each line</label>
          <span className="adm-quiet" id="ap-how">
            Company, Role, Email or job site, Link
          </span>
          <textarea id="ap-lines" className={s.short} aria-describedby="ap-how" placeholder="Acme India, Backend Intern, Email, https://acme.example/careers" value={lines} onChange={(e) => setLines(e.target.value)} />
        </div>
        <div className="adm-acts">
          <button type="submit" className="btn btn-ghost" disabled={adding.busy || !lines.trim()}>
            {adding.busy ? 'Adding...' : 'Add these applications'}
          </button>
        </div>
        <Result said={adding.said} />
      </form>
    </section>
  );
}
