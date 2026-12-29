'use client';

import { useState } from 'react';
import { JOBS_PLAN } from '@/config/brand';
import type { CampaignAnswers } from '@/lib/apply/types';
import Adzuna from './Adzuna';
import Empty from './Empty';
import Letter from './Letter';
import { fmtDate, isAdzuna, istDayStart, post, type PortalData, type PortalEmail, type PortalLink } from './shared';
import type { PortalTools } from './tools';

const PAGE = 8;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Marks the words that came from the customer's own roles and cities. */
function Matched({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(?<![\\p{L}\\d])(${words.map(escapeRe).join('|')})(?![\\p{L}\\d])`, 'giu'));
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}
    </>
  );
}

const STANDARD: [keyof CampaignAnswers, string][] = [
  ['notice_period', 'Notice period'],
  ['expected_ctc', 'Expected salary'],
  ['phone', 'Phone'],
  ['linkedin', 'LinkedIn'],
  ['portfolio', 'Portfolio'],
];

function CopyAnswer({ q, a, say }: { q: string; a: string; say: PortalTools['say'] }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(a);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      say('Your browser blocked copying. Press and hold the text to copy it.', { bad: true });
    }
  }
  return (
    <li>
      <div>
        <p className="pt-q">{q}</p>
        <p className="pt-a">{a}</p>
      </div>
      <button type="button" className="pt-btn-sm" onClick={copy} aria-label={copied ? `Copied: ${q}` : `Copy answer: ${q}`}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </li>
  );
}

function LinkJob({ link, words, standard, tools }: { link: PortalLink; words: string[]; standard: PortalLink['answers']; tools: PortalTools }) {
  const { job } = link;
  const answers = link.answers?.length ? link.answers : standard;
  const url = `/api/campaign/matches/${link.id}`;

  const applied = () =>
    tools.act(`link-${link.id}`, () => post(url, { action: 'applied' }), `Saved. ${job.company} is now in your applications.`);
  const skip = () =>
    tools.act(`link-${link.id}`, () => post(url, { action: 'skip' }), `${job.company} is off your list.`, {
      undo: () => tools.act(`link-${link.id}`, () => post(url, { action: 'unskip' }), `${job.company} is back on your list.`),
    });
  const busy = tools.busy === `link-${link.id}`;

  return (
    <li className="pt-job">
      <div className="pt-job-main">
        <h3>{job.title}</h3>
        <p className="pt-job-where">
          <strong>{job.company}</strong>
          <span>{[job.location, job.remote && !/remote/i.test(job.location) ? 'Remote' : ''].filter(Boolean).join(', ')}</span>
        </p>
        {link.reason ? (
          <p className="pt-why">
            <Matched text={link.reason} words={words} />
          </p>
        ) : null}
        {isAdzuna(job.source) ? <Adzuna /> : null}
        {answers.length ? (
          <details className="pt-answers">
            <summary>Answers to copy ({answers.length})</summary>
            <ul>
              {answers.map((x) => (
                <CopyAnswer key={x.q} q={x.q} a={x.a} say={tools.say} />
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <div className="pt-job-do">
        {job.apply_url ? (
          <a className="btn btn-black" href={job.apply_url} target="_blank" rel="noopener noreferrer">
            Open job post<span className="sr-only"> for {job.title} at {job.company}, opens in a new tab</span>
          </a>
        ) : (
          <p className="pt-hint">This post has no safe link. Search for it by company name.</p>
        )}
        <div className="pt-two">
          <button type="button" className="pt-btn-sm" disabled={busy} onClick={applied}>
            I applied<span className="sr-only"> to {job.company}</span>
          </button>
          <button type="button" className="pt-btn-sm" disabled={busy} onClick={skip}>
            Not for me<span className="sr-only">: {job.company}</span>
          </button>
        </div>
      </div>
    </li>
  );
}

function NextEmail({ email, tools }: { email: PortalEmail; tools: PortalTools }) {
  const url = `/api/campaign/matches/${email.id}`;
  const name = email.job.company;
  const skip = () =>
    tools.act(`email-${email.id}`, () => post(url, { action: 'skip' }), `We will not email ${name}.`, {
      undo: () => tools.act(`email-${email.id}`, () => post(url, { action: 'unskip' }), `The email to ${name} is back in line.`),
    });
  return (
    <li className="pt-next">
      <details>
        <summary>
          <strong>{name}</strong>
          <span>{email.job.title}</span>
        </summary>
        <Letter to={email.to_email} subject={email.subject} body={email.body} />
      </details>
      <button type="button" className="pt-btn-sm" disabled={tools.busy === `email-${email.id}`} onClick={skip}>
        Don’t send this<span className="sr-only"> to {name}</span>
      </button>
    </li>
  );
}

function headline(d: PortalData, fresh: number): { title: string; text: string } {
  const { campaign: c, links } = d;
  if (c.status === 'stopped') return { title: 'This plan has been stopped', text: c.stop_reason || 'Email us and we will tell you why.' };
  if (c.status === 'done') return { title: 'This plan is finished', text: 'We are not adding new jobs. Your links, applications and replies stay here.' };
  if (c.status === 'paused') return { title: 'You are paused', text: 'We add no new jobs and send no emails until you press Resume. The links below still work.' };
  if (fresh) return { title: `${fresh} new ${fresh === 1 ? 'job' : 'jobs'} for you today`, text: 'Open a post, copy your answers and press Apply. Then tell us with “I applied”.' };
  if (links.length) return { title: 'No new jobs yet today', text: 'We are still looking. The ones below are still open on your list.' };
  return { title: 'We are looking for your jobs', text: 'We check company career pages for open jobs that fit your roles, cities and experience.' };
}

/** What the customer has so far: three keys that open the matching list. */
function Counts({ items }: { items: { n: number; text: string; look?: boolean; go: () => void }[] }) {
  return (
    <ul className="pt-counts">
      {items.map((x) => (
        <li key={x.text} data-look={x.look || undefined}>
          <button type="button" onClick={x.go}>
            <strong>{x.n}</strong>
            {x.text}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Today({ data, tools, goTo }: { data: PortalData; tools: PortalTools; goTo: (tab: string) => void }) {
  const { campaign: c, links, upcoming, replies, applications, emailsWaiting, limit, sentToday, gmail, gmailOpen } = data;
  const [shown, setShown] = useState(PAGE);
  const answered = replies.filter((r) => r.kind === 'reply');
  const unread = answered.filter((r) => !r.read_at);
  // Typed in by hand, or applied to from the list
  const byUs = applications.filter((a) => a.via === 'Flowmanic' || a.channel === 'log').length;

  const words = [
    ...new Set(
      [...c.locations, ...c.roles, ...c.roles.flatMap((r) => r.split(/[\s/]+/)), 'remote']
        .map((w) => w.trim())
        .filter((w) => w.length > 2 && !/^(and|the|for|with)$/i.test(w)),
    ),
  ].sort((a, b) => b.length - a.length);
  const standard = STANDARD.flatMap(([k, q]) => (c.answers[k] ? [{ q, a: c.answers[k] as string }] : []));

  const today = istDayStart().getTime();
  // shown_on is a plain date, so it is read as the start of that day in India
  const isNew = (l: PortalLink) => !!l.shown_on && new Date(`${l.shown_on}T00:00:00+05:30`).getTime() >= today;
  const fresh = links.filter(isNew).length;
  const { title, text } = headline(data, fresh);
  const live = c.status === 'running' || c.status === 'paused';
  const askGmail = live && !gmail.connected && !gmail.needsReconnect && gmailOpen;

  const pause = (paused: boolean) =>
    tools.act('pause', () => post(`/api/campaign/${c.id}/pause`, { paused }), paused ? 'Paused. No new jobs and no emails.' : 'We are looking for jobs again.');

  return (
    <>
      <div className="pt-top pt-band">
        <div className="pt-say">
          <h1 className="h2">{title}</h1>
          <p className="lead">{text}</p>
          {live ? (
            <div className="btn-row">
              {c.status === 'running' ? (
                <button type="button" className="btn btn-ghost" disabled={tools.busy === 'pause'} onClick={() => pause(true)}>
                  Pause
                </button>
              ) : (
                <button type="button" className="btn btn-black" disabled={tools.busy === 'pause'} onClick={() => pause(false)}>
                  Resume
                </button>
              )}
            </div>
          ) : null}
        </div>
        <Counts
          items={[
            { n: fresh, text: 'new today', go: () => document.getElementById('links-h')?.scrollIntoView({ block: 'center' }) },
            { n: applications.filter((a) => a.status !== 'failed').length, text: 'applied', go: () => goTo('applications') },
            { n: answered.length, text: answered.length === 1 ? 'reply' : 'replies', look: unread.length > 0, go: () => goTo('replies') },
          ]}
        />
      </div>

      {unread.length ? (
        <button type="button" className="pt-newreply" onClick={() => goTo('replies')}>
          <strong>
            {unread.length === 1 ? `${unread[0].from_name || unread[0].from_email} replied` : `${unread.length} new replies`}
          </strong>
          <span>{unread.length === 1 ? 'Read the reply' : 'Read your replies'}</span>
        </button>
      ) : null}
      {live && gmail.needsReconnect ? (
        <button type="button" className="pt-newreply" onClick={() => goTo('setup')}>
          <strong>Google has ended our permission to send from your Gmail</strong>
          <span>Allow Gmail again</span>
        </button>
      ) : null}

      {live && data.isBundle ? (
        c.answers.apply_ok ? (
          <p className="notice-box is-blue">
            We have applied to {byUs} {byUs === 1 ? 'opening' : 'openings'} for you, of up to {JOBS_PLAN.applications}. Want one of these yourself? Apply and press “I applied”, so we do not send it twice.
          </p>
        ) : (
          <button type="button" className="pt-newreply" onClick={() => goTo('setup')}>
            <strong>We can apply for you, but we need your permission</strong>
            <span>Open Your jobs in Setup</span>
          </button>
        )
      ) : null}

      <div className={emailsWaiting ? 'pt-cols pt-cols--two' : 'pt-cols'}>
        <section className="pt-sheet" aria-labelledby="links-h">
          <header>
            <h2 id="links-h">Today’s job links</h2>
            {links.length ? (
              <p>
                {fresh ? `${fresh} new today` : 'Nothing new yet today'}
                {links.length > fresh ? `, ${links.length - fresh} from earlier` : ''}. You press Apply on the page that opens.
              </p>
            ) : null}
          </header>
          {links.length ? (
            <ul>
              {links.slice(0, shown).map((l) => (
                <LinkJob key={l.id} link={l} words={words} standard={standard} tools={tools} />
              ))}
            </ul>
          ) : (
            <Empty level={3} title="No links are waiting">
              <p>
                {c.status === 'running'
                  ? 'When we find a job that fits, it shows up here with your answers ready to copy. If nothing comes in a few days, add more roles or cities.'
                  : 'New links show up here while your plan is running.'}
              </p>
              {c.status === 'running' ? (
                <button type="button" className="btn btn-ghost" onClick={() => goTo('setup')}>
                  Change my roles and cities
                </button>
              ) : null}
            </Empty>
          )}
          {links.length > shown ? (
            <button type="button" className="btn btn-ghost pt-more" onClick={() => setShown(shown + PAGE)}>
              Show {Math.min(PAGE, links.length - shown)} more
            </button>
          ) : null}
        </section>

        {emailsWaiting ? (
          <section className="pt-sheet pt-sheet--next" aria-labelledby="next-h">
            <header>
              <h2 id="next-h">Next emails</h2>
              <p>
                {gmail.connected
                  ? 'These posts take applications by email, so we send them for you. Open one to read it before it goes.'
                  : 'These posts take applications by email. They are written, and go out once you allow Gmail.'}
              </p>
            </header>
            <ul>
              {upcoming.map((e) => (
                <NextEmail key={e.id} email={e} tools={tools} />
              ))}
            </ul>
            {emailsWaiting > upcoming.length ? <p className="pt-foot">{emailsWaiting - upcoming.length} more after these.</p> : null}
            {gmail.connected && c.status === 'running' ? (
              <p className="pt-foot">
                {sentToday} sent today. We send up to {limit} a day right now
                {limit < 40 ? ', and go up slowly because Gmail can block an account that suddenly sends a lot' : ''}.
                {c.first_sent_at ? ` Your first one went out on ${fmtDate(c.first_sent_at)}.` : ''}
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      {askGmail ? (
        <section className="pt-offer" aria-labelledby="gmail-h">
          <h2 id="gmail-h">Allow Gmail, if you like</h2>
          <p>A few posts take applications by email. Allow Gmail and we send those for you. We can only send, never read your inbox.</p>
          <button type="button" className="btn btn-ghost" onClick={() => goTo('setup')}>
            See how it works
          </button>
        </section>
      ) : null}
    </>
  );
}
