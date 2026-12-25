'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Group, Service, State } from '@/lib/admin/connections';
import ConnectionTestAlert from './ConnectionTestAlert';
import css from './connections.module.css';

interface Useful {
  name: string;
  about: string;
  label: string;
  href: string;
}
interface Props {
  /** What the settings say. Shown until the live checks are in. */
  initial: Service[];
  notes: Record<Group, string>;
  settingsUrl: string;
  useful: Useful[];
}

const GROUPS: { id: Group; title: string }[] = [
  { id: 'sell', title: 'Needed to sell' },
  { id: 'team', title: 'For you and your team' },
  { id: 'later', title: 'For matched jobs' },
];
const WORDS: Record<State, string> = {
  working: 'Working',
  set: 'Set, not tested',
  missing: 'Not set up',
  problem: 'Has a problem',
  unknown: 'Can’t be checked from here',
};
const LOOK: Record<State, string> = { working: 'is-blue', set: 'is-soft', missing: 'is-warn', problem: 'is-warn', unknown: 'is-soft' };

function OpenButton({ href, label }: { href: string; label: string }) {
  if (href.startsWith('/')) return <Link className={`btn btn-ghost ${css.open}`} href={href}>{label}</Link>;
  return (
    <a className={`btn btn-ghost ${css.open}`} href={href} target="_blank" rel="noopener noreferrer">
      {label}
      <span className="sr-only"> (opens a new tab)</span>
    </a>
  );
}

function Row({ service: s, checking, settingsUrl }: { service: Service; checking: boolean; settingsUrl: string }) {
  return (
    <li className={css.row}>
      <div className={css.what}>
        <h3>{s.name}</h3>
        <p>{s.effect}</p>
      </div>
      <div className={css.now}>
        {checking ? (
          <span className="status-pill">Checking</span>
        ) : (
          <span className={`status-pill ${s.stops ? 'is-err' : LOOK[s.state]}`}>
            {WORDS[s.state]}
            {s.stops && ', stops sales'}
          </span>
        )}
        {s.detail && <p>{s.detail}</p>}
        {s.missing.length > 0 && (
          <p>
            <strong>What to add:</strong>{' '}
            {s.missing.map((name, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <code>{name}</code>
              </span>
            ))}
            .{' '}
            <a className="pt-link" href={settingsUrl} target="_blank" rel="noopener noreferrer">
              Add it in Vercel<span className="sr-only"> for {s.name} (opens a new tab)</span>
            </a>
          </p>
        )}
      </div>
      <OpenButton {...s.link} />
    </li>
  );
}

export default function ConnectionsBoard({ initial, notes, settingsUrl, useful }: Props) {
  const [services, setServices] = useState(initial);
  const [checking, setChecking] = useState(true);
  const [checkedAt, setCheckedAt] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    setError('');
    try {
      const res = await fetch('/api/admin/connections', { cache: 'no-store' });
      const out = (await res.json().catch(() => null)) as { services?: Service[]; checkedAt?: string; error?: string } | null;
      if (!res.ok || !out?.services || !out.checkedAt) throw new Error(out?.error || 'The live checks did not run. Press “Check again” in a minute.');
      setServices(out.services);
      setCheckedAt(out.checkedAt);
    } catch (e) {
      // A failed fetch has a technical message, so it gets our own words
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : 'The live checks did not run. Look at your internet connection, then press “Check again”.');
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }, []);
  useEffect(() => void check(), [check]);

  const stops = services.filter((s) => s.stops);
  const time = checkedAt && new Date(checkedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' });
  let summary: ReactNode = 'Checking every service now.';
  if (!checking && time) {
    summary = `Last checked at ${time}. ${stops.length ? `This stops sales now: ${stops.map((s) => s.name).join(', ')}.` : 'No service here is stopping sales.'}`;
  } else if (!checking) summary = 'Not checked yet. Below is only what the settings say.';

  return (
    <>
      <header className="adm-head">
        <div>
          <h1>Connections</h1>
          <p>Every service Flowmanic uses, and whether it works right now.</p>
          <p aria-live="polite">{summary}</p>
        </div>
        <button type="button" className="btn btn-black" onClick={check} disabled={checking}>
          {checking ? 'Checking' : 'Check again'}
        </button>
      </header>

      {error && (
        <div className="notice-box is-err" role="alert">
          {error}
        </div>
      )}

      <p className={css.why}>
        Keys are added in Vercel’s settings and never typed or shown here, because someone who got into this dashboard could then take over your accounts. After you add one, deploy the site again in Vercel.
      </p>

      {GROUPS.map((g) => (
        <section key={g.id} className="adm-sheet" aria-labelledby={`group-${g.id}`}>
          <header>
            <h2 id={`group-${g.id}`}>{g.title}</h2>
            {notes[g.id] && <p className="adm-quiet">{notes[g.id]}</p>}
          </header>
          <ul className={css.rows}>
            {services
              .filter((s) => s.group === g.id)
              .map((s) => (
                <Row key={s.id} service={s} checking={checking && s.live} settingsUrl={settingsUrl} />
              ))}
          </ul>
          {g.id === 'team' && <ConnectionTestAlert />}
        </section>
      ))}

      <section className="adm-sheet" aria-labelledby="group-useful">
        <header>
          <h2 id="group-useful">Useful links</h2>
        </header>
        <ul className={css.rows}>
          {useful.map((u) => (
            <li key={u.name} className={`${css.row} ${css.plain}`}>
              <div className={css.what}>
                <h3>{u.name}</h3>
                <p>{u.about}</p>
              </div>
              <OpenButton href={u.href} label={u.label} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
