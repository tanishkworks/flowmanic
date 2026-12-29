'use client';

import { uploadProblem } from '@/lib/supabase/upload-problem';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { FulfillmentRow } from '@/lib/supabase/types';
import { JOBS_PLAN } from '@/config/brand';
import LinkedIn from './LinkedIn';
import { post, resumeName, type MissingStep, type PortalData } from './shared';
import TagInput from './TagInput';
import type { PortalTools } from './tools';

const CITIES = ['Bengaluru', 'Pune', 'Hyderabad', 'Mumbai', 'Delhi NCR', 'Chennai'];
const YEARS = [
  [0, 'No work experience yet'],
  [0.5, '6 months'],
  [1, '1 year'],
  [1.5, '1 year 6 months'],
  [2, '2 years'],
  [3, '3 years'],
  [4, '4 years'],
  [5, '5 years'],
  [6, '6 years'],
  [8, '8 years'],
  [10, '10 years'],
  [15, '15 years or more'],
] as const;

type State = 'done' | 'todo' | 'wait' | 'extra';
const STATE: Record<State, string> = { done: 'Done', todo: 'To do', wait: 'We are on it', extra: 'Optional' };

function Step({ n, title, state, summary, open, onToggle, children }: { n: number; title: string; state: State; summary: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <li className="pt-step" data-state={state} data-open={open || undefined}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`step-${n}`} onClick={onToggle}>
          <span className="pt-step-n" aria-hidden="true">
            {state === 'done' ? (
              <svg viewBox="0 0 20 20">
                <path d="M4 10.5l4 4 8-9" />
              </svg>
            ) : (
              n
            )}
          </span>
          <span className="pt-step-t">
            {title}
            <small>{summary}</small>
          </span>
          <span className="pt-step-s">{STATE[state]}</span>
        </button>
      </h2>
      {open ? (
        <div className="pt-step-body" id={`step-${n}`}>
          {children}
        </div>
      ) : null}
    </li>
  );
}

function JobsForm({ data, tools, onSaved }: { data: PortalData; tools: PortalTools; onSaved: () => void }) {
  const c = data.campaign;
  const [roles, setRoles] = useState(c.roles);
  const [locations, setLocations] = useState(c.locations);
  const [remote, setRemote] = useState(c.remote_ok);
  const [excluded, setExcluded] = useState(c.excluded_companies);
  const [error, setError] = useState('');
  const known = YEARS.some(([y]) => y === Number(c.experience_years));

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError('');
    const body = {
      roles,
      locations,
      remote_ok: remote,
      experience_years: f.get('years'),
      excluded_companies: excluded,
      answers: {
        apply_ok: f.get('applyOk') === 'on',
        notice_period: f.get('notice'),
        current_ctc: f.get('salaryNow'),
        expected_ctc: f.get('salary'),
        phone: f.get('phone'),
        linkedin: f.get('linkedin'),
        portfolio: f.get('portfolio'),
      },
    };
    let problem: string | null = null;
    const ok = await tools.act(
      'prefs',
      async () => {
        const res = await post(`/api/campaign/${c.id}/preferences`, body);
        problem = res.error;
        return res;
      },
      'Your jobs are saved.',
      { quiet: true },
    );
    if (ok) onSaved();
    else if (problem) setError(problem);
  }

  return (
    <form className="form" onSubmit={save} noValidate>
      <TagInput id="st-roles" label="Job roles" hint="Up to 10. Use the names companies use in job posts." placeholder="Backend developer" values={roles} max={10} onChange={setRoles} />
      <TagInput id="st-cities" label="Cities" placeholder="Type a city" values={locations} suggestions={CITIES} max={15} onChange={setLocations} />
      <label className="pt-check full">
        <input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} />
        <span>Include remote jobs</span>
      </label>
      <div className="field">
        <label htmlFor="st-years">Work experience</label>
        <select id="st-years" name="years" defaultValue={String(Number(c.experience_years))}>
          {known ? null : <option value={String(Number(c.experience_years))}>{Number(c.experience_years)} years</option>}
          {YEARS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <TagInput id="st-out" label="Companies to leave out" hint="For example your current employer." placeholder="Company name" values={excluded} max={50} onChange={setExcluded} />

      <div className="pt-formhead full">
        <h3>Answers that job forms ask for</h3>
        <p>You type them once. We use them as they are, and leave out anything you leave empty.</p>
      </div>
      <div className="field">
        <label htmlFor="st-notice">When can you start?</label>
        <input id="st-notice" name="notice" maxLength={80} placeholder="Immediately, or 30 days" defaultValue={c.answers.notice_period} />
      </div>
      <div className="field">
        <label htmlFor="st-now">
          Salary now <em>(optional)</em>
        </label>
        <input id="st-now" name="salaryNow" maxLength={80} placeholder="3.5 lakh a year" defaultValue={c.answers.current_ctc} />
      </div>
      <div className="field">
        <label htmlFor="st-salary">Expected salary</label>
        <input id="st-salary" name="salary" maxLength={80} placeholder="4 to 6 lakh a year" defaultValue={c.answers.expected_ctc} />
      </div>
      <div className="field">
        <label htmlFor="st-phone">Phone</label>
        <input id="st-phone" name="phone" type="tel" autoComplete="tel" maxLength={25} placeholder="98765 43210" defaultValue={c.answers.phone} />
      </div>
      <div className="field">
        <label htmlFor="st-li">LinkedIn</label>
        <input id="st-li" name="linkedin" type="url" inputMode="url" maxLength={300} placeholder="linkedin.com/in/yourname" defaultValue={c.answers.linkedin} />
      </div>
      <div className="field">
        <label htmlFor="st-web">
          Portfolio or GitHub <em>(optional)</em>
        </label>
        <input id="st-web" name="portfolio" type="url" inputMode="url" maxLength={300} placeholder="github.com/yourname" defaultValue={c.answers.portfolio} />
      </div>
      {data.isBundle ? (
        <>
          <div className="pt-formhead full">
            <h3>May we apply for you?</h3>
            <p>
              A person from our team applies to up to {JOBS_PLAN.applications} openings that fit you. They use your approved resume and only the answers above. We never ask for a password, so posts that need your own account stay on your list for you.
            </p>
          </div>
          <label className="pt-check full">
            <input type="checkbox" name="applyOk" defaultChecked={!!c.answers.apply_ok} />
            <span>Yes, Flowmanic may send my resume, contact details and these answers to employers for me. I can take this back here at any time.</span>
          </label>
        </>
      ) : null}
      {error ? (
        <div className="notice-box is-err full" role="alert">
          {error}
        </div>
      ) : null}
      <div className="full">
        <button type="submit" className="btn btn-black" disabled={tools.busy === 'prefs'}>
          {tools.busy === 'prefs' ? 'Saving...' : 'Save my jobs'}
        </button>
      </div>
    </form>
  );
}

function ResumeStep({ data, userId, files, tools, onDone }: { data: PortalData; userId: string; files: ReactNode; tools: PortalTools; onDone: () => void }) {
  const c = data.campaign;
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const approved = !!c.resume_approved_at;
  const newer = data.deliveredPath && data.deliveredPath !== c.resume_path ? data.deliveredPath : null;

  // Another file means the tick no longer counts
  useEffect(() => setConfirmed(false), [c.resume_path]);

  async function run(key: string, work: () => Promise<{ error: string | null }>, done: string) {
    setError('');
    let problem: string | null = null;
    const ok = await tools.act(
      key,
      async () => {
        const res = await work();
        problem = res.error;
        return res;
      },
      done,
      { quiet: true },
    );
    if (!ok && problem) setError(problem);
    return ok;
  }

  const usePath = (path: string) => post(`/api/campaign/${c.id}/resume`, { path });

  async function upload(file: File | undefined) {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    if (!/\.(pdf|docx)$/i.test(file.name)) return setError('Choose a PDF or DOCX file. An old .doc file has to be saved as DOCX first.');
    if (file.size > 5 * 1024 * 1024) return setError('This file is over 5 MB. Save a smaller version and try again.');
    await run(
      'resume',
      async () => {
        const supabase = createClient();
        if (!supabase) return { error: 'Uploads are not open yet.' };
        const pdf = /\.pdf$/i.test(file.name);
        const path = `${userId}/uploads/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/\.{2,}/g, '.').slice(-100)}`;
        const { error: upErr } = await supabase.storage.from('resumes').upload(path, file, {
          upsert: false,
          contentType: pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        if (upErr) return { error: uploadProblem(upErr.message) };
        return usePath(path);
      },
      'New resume saved. Open it, then approve it.',
    );
  }

  async function approve() {
    const ok = await run('approve', () => post(`/api/campaign/${c.id}/approve`, { path: c.resume_path, confirmed }), 'Resume approved.');
    if (ok) onDone();
  }

  const busy = tools.busy === 'resume' || tools.busy === 'approve';

  return (
    <>
      {c.resume_path ? (
        <div className="pt-file">
          <svg viewBox="0 0 34 44" aria-hidden="true">
            <path className="page" d="M1 1h22l10 10v32H1z" />
            <path d="M23 1v10h10M8 18h18M8 25h18M8 32h11" />
          </svg>
          <div>
            <strong>{resumeName(c.resume_path)}</strong>
            <p>We match jobs to this file.</p>
          </div>
          <a className="btn btn-ghost" href={`/api/campaign/${c.id}/resume`} target="_blank" rel="noopener noreferrer">
            Open my resume<span className="sr-only">, opens in a new tab</span>
          </a>
        </div>
      ) : data.isBundle ? (
        <p>We rewrite your resume first, within 48 hours. When it is ready, it shows here for you to check and approve. We look for jobs after that.</p>
      ) : (
        <p>Upload the resume you apply with. We match jobs to what it says.</p>
      )}
      {files}

      {newer && c.resume_path ? (
        <div className="notice-box is-blue">
          We have delivered a different version for you.{' '}
          <button type="button" className="pt-link" disabled={busy} onClick={() => run('resume', () => usePath(newer), 'Changed. Open it, then approve it.')}>
            Use the rewritten resume
          </button>
        </div>
      ) : null}

      {c.resume_path && !approved ? (
        <div className="pt-approve">
          <label className="pt-check">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>I opened this file, and everything in it is true.</span>
          </label>
          <button type="button" className="btn btn-black" disabled={!confirmed || busy} onClick={approve}>
            {tools.busy === 'approve' ? 'Reading your resume...' : 'Approve this resume'}
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="notice-box is-err" role="alert">
          {error}
        </div>
      ) : null}

      {c.resume_path || !data.isBundle ? (
        <div className="pt-swap">
          <input ref={picker} id="st-file" className="sr-only" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
          <label htmlFor="st-file" className={c.resume_path ? 'pt-link' : 'btn btn-black'}>
            {tools.busy === 'resume' ? 'Uploading...' : c.resume_path ? 'Upload a different file' : 'Upload my resume'}
          </label>
          <p className="pt-hint">
            PDF or DOCX, up to 5 MB.
            {approved ? ' A new file needs your approval again, and new jobs wait until then.' : ''}
          </p>
        </div>
      ) : null}
    </>
  );
}

function GmailStep({ data, tools }: { data: PortalData; tools: PortalTools }) {
  const { gmail, gmailOpen } = data;
  const [sure, setSure] = useState(false);

  if (!gmailOpen && !gmail.connected) return <p>Gmail cannot be connected right now. Your job links work without it.</p>;
  if (gmail.connected) {
    return (
      <>
        <p>
          Emails go out from <strong className="pt-break">{gmail.address}</strong>. You can see each one in your Gmail Sent folder.
        </p>
        {sure ? (
          <div className="notice-box is-err">
            <p>Emails stop at once. Your applications and replies stay here.</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-black"
                disabled={tools.busy === 'gmail'}
                onClick={async () => {
                  if (await tools.act('gmail', () => post('/api/gmail/disconnect'), 'Gmail is disconnected. No more emails will go out.')) setSure(false);
                }}
              >
                Yes, disconnect
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setSure(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="pt-link" onClick={() => setSure(true)}>
            Disconnect Gmail
          </button>
        )}
      </>
    );
  }
  return (
    <>
      {gmail.needsReconnect ? (
        <div className="notice-box is-err">
          Google has ended the permission for <span className="pt-break">{gmail.address || 'your Gmail'}</span>. This happens when you change your password or remove the permission. Allow it again to keep sending.
        </div>
      ) : null}
      <p>A few posts take applications by email. Allow Gmail and we send those for you. Companies get the email from your own address, with your name on it. Google opens and asks you to say yes.</p>
      <dl className="pt-can">
        <div>
          <dt>We can</dt>
          <dd>Send emails from your Gmail</dd>
        </div>
        <div data-no>
          <dt>We cannot</dt>
          <dd>Open, search or delete anything in your inbox</dd>
        </div>
      </dl>
      {/* A plain link: this leaves the site for Google, so it must never be loaded in advance */}
      <a className="btn btn-black" href="/api/gmail/connect">
        {gmail.needsReconnect ? 'Allow Gmail again' : 'Allow Gmail'}
      </a>
      <p className="pt-hint">You can take this back at any time, here or in your Google account.</p>
    </>
  );
}

const WORDS = ['No', 'One', 'Two'];

export default function Setup({ data, userId, fulfillment, onDownload, tools }: { data: PortalData; userId: string; fulfillment?: FulfillmentRow; onDownload: (path: string | null) => void; tools: PortalTools }) {
  const { campaign: c, missing, gmail } = data;
  const ended = c.status === 'stopped' || c.status === 'done';
  const waiting = data.isBundle && !c.resume_path;
  const has = (s: MissingStep) => missing.includes(s);
  const order: MissingStep[] = ['preferences', 'resume'];
  const firstOpen = order.find((s) => has(s) && !(s === 'resume' && waiting)) ?? (waiting ? 'resume' : null);
  // Offered once the two steps are done, and only when it can really be connected
  const showGmail = gmail.connected || gmail.needsReconnect || (data.gmailOpen && !missing.length);
  const [open, setOpen] = useState<MissingStep | 'gmail' | null>(missing.length ? firstOpen : showGmail && !gmail.connected ? 'gmail' : null);
  const toggle = (s: MissingStep | 'gmail') => setOpen(open === s ? null : s);

  // When a step is finished, the next one opens
  const before = useRef(missing.join());
  useEffect(() => {
    if (before.current === missing.join()) return;
    const fewer = missing.length < before.current.split(',').filter(Boolean).length;
    before.current = missing.join();
    if (fewer) setOpen(firstOpen);
  }, [missing, firstOpen]);

  const left = missing.length;
  const title = ended
    ? 'Your setup'
    : c.status !== 'setup'
      ? 'Your setup'
      : left === 1 && waiting
        ? 'We are rewriting your resume'
        : left === 0
          ? 'You are all set'
          : `${WORDS[left]} ${left === 1 ? 'step' : 'steps'} left before we start`;
  const lead = ended
    ? 'This plan has ended, so nothing here can be changed.'
    : c.status === 'setup'
      ? left === 1 && waiting
        ? 'You will see it here within 48 hours. Check it, approve it, and we start.'
        : left === 1 ? 'We start looking for jobs as soon as it is done.' : 'We start looking for jobs as soon as both are done.'
      : 'Change anything here. It counts from the next job we match.';

  const files =
    fulfillment?.delivered_docx_path && data.isBundle ? (
      <button type="button" className="btn btn-ghost" onClick={() => onDownload(fulfillment.delivered_docx_path)}>
        Download resume, Word
      </button>
    ) : null;

  return (
    <>
      <div className="pt-title pt-title--say pt-band">
        <h1 className="h2">{title}</h1>
        <p className="lead">{lead}</p>
      </div>
      <ol className="pt-steps">
        <Step
          n={1}
          title="Your jobs"
          state={has('preferences') ? 'todo' : 'done'}
          summary={c.roles.length ? [c.roles.join(', '), [...c.locations, ...(c.remote_ok ? [c.locations.length ? 'remote' : 'Remote'] : [])].join(', ')].filter(Boolean).join('. ') : 'Roles, cities and answers for job forms'}
          open={open === 'preferences'}
          onToggle={() => toggle('preferences')}
        >
          <fieldset disabled={ended} className="pt-plain">
            <JobsForm data={data} tools={tools} onSaved={() => setOpen(null)} />
          </fieldset>
        </Step>
        <Step
          n={2}
          title="Your resume"
          state={waiting ? 'wait' : has('resume') ? 'todo' : 'done'}
          summary={waiting ? 'Being rewritten' : c.resume_path ? (c.resume_approved_at ? `${resumeName(c.resume_path)}, approved` : 'Check it and approve it') : 'Upload the resume we should match jobs to'}
          open={open === 'resume'}
          onToggle={() => toggle('resume')}
        >
          <fieldset disabled={ended} className="pt-plain">
            <ResumeStep data={data} userId={userId} files={files} tools={tools} onDone={() => setOpen(null)} />
          </fieldset>
        </Step>
        {showGmail ? <Step
          n={3}
          title="Allow Gmail"
          state={gmail.connected ? 'done' : gmail.needsReconnect ? 'todo' : 'extra'}
          summary={gmail.connected ? gmail.address : gmail.needsReconnect ? 'Google needs your permission again' : 'For the few posts that take applications by email'}
          open={open === 'gmail'}
          onToggle={() => toggle('gmail')}
        >
          <GmailStep data={data} tools={tools} />
        </Step> : null}
      </ol>
      {data.isBundle ? <LinkedIn notes={fulfillment?.audit_notes} /> : null}
      {open !== 'resume' && files ? <div className="pt-files-under">{files}</div> : null}
    </>
  );
}
