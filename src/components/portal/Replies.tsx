'use client';

import { useState } from 'react';
import type { MatchOutcome } from '@/lib/apply/types';
import Empty from './Empty';
import { fmtDateTime, post, type PortalApplication, type PortalReply } from './shared';
import type { PortalTools } from './tools';

const KIND: Record<PortalReply['kind'], string | null> = {
  reply: null,
  auto: 'Automatic reply',
  bounce: 'Email came back',
  optout: 'Asked for no more emails',
};

const isEmail = (v: string) => /^[^\s@<>()",;:?&#%]+@[^\s@<>()",;:?&#%]+\.[^\s@<>()",;:?&#%]+$/.test(v);

function ReplyItem({ r, app, tools }: { r: PortalReply; app?: PortalApplication; tools: PortalTools }) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState(!!r.read_at);
  const who = r.from_name || r.from_email;
  const subject = r.subject || 'No subject';

  function toggle() {
    setOpen(!open);
    if (!open && !read) {
      setRead(true);
      // Reading is not blocked by this. If it fails, the reply shows as new again next time.
      void post(`/api/campaign/replies/${r.id}`);
    }
  }

  const mark = (outcome: MatchOutcome) => {
    const next = app?.outcome === outcome ? 'replied' : outcome;
    const word = next === 'interview' ? 'Marked as interview.' : next === 'rejected' ? 'Marked as not selected.' : 'Mark removed.';
    void tools.act(`rep-${r.id}`, () => post(`/api/campaign/matches/${r.match_id}`, { action: 'outcome', outcome: next }), word);
  };
  const busy = tools.busy === `rep-${r.id}`;
  const human = r.kind === 'reply' || r.kind === 'auto';

  return (
    <li className="pt-row pt-reply" data-open={open || undefined} data-new={!read || undefined}>
      <button type="button" className="pt-row-head" aria-expanded={open} aria-controls={`rep-${r.id}`} onClick={toggle}>
        <span className="pt-row-name">
          <strong>
            {who}
            {!read ? <mark>New</mark> : null}
          </strong>
          <span>{subject}</span>
        </span>
        <span className="pt-row-date">{fmtDateTime(r.received_at)}</span>
        {KIND[r.kind] ? <span className={`status-pill ${r.kind === 'bounce' ? 'is-err' : ''}`}>{KIND[r.kind]}</span> : null}
      </button>
      {open ? (
        <div className="pt-row-body pt-reply-body" id={`rep-${r.id}`}>
          <p className="pt-hint">
            From {r.from_email}
            {app ? `, about ${app.title} at ${app.company}` : ''}
          </p>
          <div className="pt-reply-text">{r.body_text || 'This email has no text.'}</div>
          {r.attachment_names.length ? <p className="pt-hint">Files they attached: {r.attachment_names.join(', ')}. Open them from your inbox.</p> : null}
          {human ? (
            <div className="btn-row">
              {isEmail(r.from_email) ? (
                <a
                  className="btn btn-black"
                  href={`mailto:${encodeURIComponent(r.from_email).replace(/%40/g, '@')}?subject=${encodeURIComponent(/^re:/i.test(subject) ? subject : `Re: ${subject}`)}`}
                >
                  Reply from my email
                </a>
              ) : null}
              <button type="button" className="btn btn-ghost" aria-pressed={app?.outcome === 'interview'} disabled={busy} onClick={() => mark('interview')}>
                Interview
              </button>
              <button type="button" className="btn btn-ghost" aria-pressed={app?.outcome === 'rejected'} disabled={busy} onClick={() => mark('rejected')}>
                Not selected
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export default function Replies({ replies, applications, tools }: { replies: PortalReply[]; applications: PortalApplication[]; tools: PortalTools }) {
  const byId = new Map(applications.map((a) => [a.id, a]));
  return (
    <section aria-labelledby="rep-h">
      <div className="pt-title pt-band">
        <h1 className="h2" id="rep-h">
          Replies
        </h1>
      </div>
      {replies.length ? (
        <>
          <p className="pt-count">Shown as plain text, so nothing inside an email can load or run here. You answer from your own email app.</p>
          <ul className="pt-list" aria-label="Replies">
            {replies.map((r) => (
              <ReplyItem key={r.id} r={r} app={byId.get(r.match_id)} tools={tools} />
            ))}
          </ul>
        </>
      ) : (
        <Empty title="No replies yet">
          <p>When a company answers, you can read it here. Many companies only write to the people they want to call, so quiet days are normal.</p>
        </Empty>
      )}
    </section>
  );
}
