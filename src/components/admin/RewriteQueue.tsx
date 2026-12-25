'use client';

import Link, { useLinkStatus } from 'next/link';
import { useState } from 'react';
import { STATUS_TEXT, type Group } from '@/lib/admin/rewrites';
import type { QueueItem } from './RewriteTypes';
import s from './rewrites.module.css';
import { dueText } from './ui';

const CHIP: Record<Group, string> = { todo: 'To do', finished: 'Finished', applying: 'Matched jobs' };
const EMPTY: Record<Group, string> = {
  todo: 'No rewrites are waiting. When you approve a payment for a rewrite, it appears here.',
  finished: 'Nothing is finished yet. A rewrite moves here when you finish it and email the customer.',
  applying: 'No customers have this plan.',
};

function Pill({ x }: { x: QueueItem }) {
  const { pending } = useLinkStatus();
  if (pending) return <span className="status-pill">Opening...</span>;
  if (x.unpaid) return <span className="status-pill is-warn">{x.unpaid}</span>;
  if (x.noResume) return <span className="status-pill is-warn">Waiting for resume</span>;
  if (x.left !== null) return <span className={`status-pill ${x.left < 0 ? 'is-err' : 'is-soft'}`}>{dueText(x.left)}</span>;
  return <span className="status-pill is-soft">{x.group === 'finished' ? 'Finished' : STATUS_TEXT[x.status]}</span>;
}

export default function RewriteQueue({ items, openCut, doneCut, current, start }: { items: QueueItem[]; openCut: number; doneCut: number; current?: string; start: Group }) {
  const [group, setGroup] = useState<Group>(start);
  const count = (g: Group) => items.filter((x) => x.group === g).length;
  const chips = (['todo', 'finished', 'applying'] as const).filter((g) => g !== 'applying' || count(g));
  const shown = items.filter((x) => x.group === group);

  return (
    <section className="adm-sheet" aria-label="Rewrites">
      <div className="adm-chips" role="group" aria-label="Which jobs to show">
        {chips.map((g) => (
          <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>
            {CHIP[g]} ({count(g)}{g === 'finished' && doneCut ? '+' : ''})
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className={s.queue}>
          {shown.map((x) => (
            <li key={x.id}>
              <Link href={`/admin/rewrites?id=${x.id}`} prefetch={false} aria-current={x.id === current || undefined}>
                <span>
                  <strong>{x.name}</strong>
                  <small>
                    {x.plan}, {x.role}
                  </small>
                  {x.group === 'todo' || x.trial ? <small>{[x.group === 'todo' && STATUS_TEXT[x.status], x.trial && 'Test order'].filter(Boolean).join('. ')}</small> : null}
                </span>
                <Pill x={x} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="adm-empty">{EMPTY[group]}</p>
      )}
      {group !== 'finished' && openCut ? <p className="adm-quiet">Showing the 500 oldest open jobs. {openCut} newer ones come after these are done.</p> : null}
      {group === 'finished' && doneCut ? <p className="adm-quiet">Showing the 100 finished most recently. {doneCut} older ones are not in this list.</p> : null}
    </section>
  );
}
