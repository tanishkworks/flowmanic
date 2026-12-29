'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Reads from '@/components/portal/Reads';
import { brand, planMap, whatsappUrl } from '@/config/brand';
import { createClient } from '@/lib/supabase/client';
import { fileProblem, includesApplying, isRewrite, MIME, STATUS_TEXT, uploadPath, UPLOADS, type FileKind, type UploadKind } from '@/lib/admin/rewrites';
import type { FulfillmentRow } from '@/lib/supabase/types';
import RewriteApplying from './RewriteApplying';
import RewriteLinkedIn from './RewriteLinkedIn';
import { Result, useSave } from './RewriteSave';
import type { Job } from './RewriteTypes';
import s from './rewrites.module.css';
import { dueText } from './ui';

/** Opens a file. The server finds it by the job and the kind of file, so no path is ever sent from here. */
function Download({ job, kind, children, main }: { job: Job; kind: FileKind; children: ReactNode; main?: boolean }) {
  const [error, setError] = useState('');
  const { send } = useSave(job.id);
  async function open() {
    setError('');
    // Opened before waiting for the link, because phones block windows that open later
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const { url } = await send<{ url: string }>('link', { kind });
      if (win) win.location.href = url;
      else window.location.href = url;
    } catch (e) {
      win?.close();
      setError((e instanceof Error && e.message) || 'The file did not open. Please try again.');
    }
  }
  return (
    <div>
      <button type="button" className={main ? 'btn btn-black' : 'pt-btn-sm'} onClick={open}>
        {children}
      </button>
      <Result said={error ? { text: error, bad: true } : null} />
    </div>
  );
}

function Status({ job }: { job: Job }) {
  const { busy, said, run, send } = useSave(job.id);
  const rewrite = isRewrite(job.plan);
  const choices = (['submitted', 'in_review', 'in_progress', ...(rewrite ? [] : (['completed'] as const))] as const);
  return (
    <div className={s.status}>
      <p id="job-status">Status. The customer sees it in their account.</p>
      <div className="adm-chips" role="group" aria-labelledby="job-status">
        {choices.map((x) => (
          <button key={x} type="button" aria-pressed={job.status === x} disabled={busy} onClick={() => job.status !== x && run(() => send('update', { status: x }), () => ({ text: `Status saved: ${STATUS_TEXT[x]}.` }))}>
            {STATUS_TEXT[x]}
          </button>
        ))}
      </div>
      <Result said={said} />
    </div>
  );
}

const pad = (flaws: string[]) => [...flaws, '', '', ''].slice(0, Math.max(3, flaws.length));

function Notes({ job, onDirty }: { job: Job; onDirty: (dirty: boolean) => void }) {
  const { busy, said, run, send, clear } = useSave(job.id);
  const [saved, setSaved] = useState({ flaws: pad(job.flaws), bullet: job.bullet });
  const [flaws, setFlaws] = useState(saved.flaws);
  const [bullet, setBullet] = useState(saved.bullet);
  const dirty = bullet.trim() !== saved.bullet.trim() || flaws.some((x, i) => x.trim() !== (saved.flaws[i] ?? '').trim());
  const any = saved.bullet || saved.flaws.some(Boolean);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  async function save() {
    const out = await run(
      () => send<{ saved: { audit_notes: { flaws: string[]; rewritten_bullet: string } } }>('update', { notes: { flaws, rewritten_bullet: bullet } }),
      () => ({ text: 'Saved. The customer can see this now.' }),
    );
    if (!out) return;
    const next = { flaws: pad(out.saved.audit_notes.flaws), bullet: out.saved.audit_notes.rewritten_bullet };
    setSaved(next);
    setFlaws(next.flaws);
    setBullet(next.bullet);
  }

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset className={s.form} disabled={busy}>
        <legend className="sr-only">Problems and one rewritten line</legend>
        {flaws.map((x, i) => (
          <div className="field" key={i}>
            <label htmlFor={`flaw-${i}`}>Problem {i + 1}</label>
            <input
              id={`flaw-${i}`}
              maxLength={300}
              placeholder={i ? undefined : 'Example: The skills are inside a picture, so software cannot read them.'}
              value={x}
              onChange={(e) => {
                clear();
                setFlaws(flaws.map((old, n) => (n === i ? e.target.value : old)));
              }}
            />
          </div>
        ))}
        <div className="field">
          <label htmlFor="bullet">One line from their resume, rewritten</label>
          <textarea
            id="bullet"
            className={s.short}
            maxLength={500}
            value={bullet}
            onChange={(e) => {
              clear();
              setBullet(e.target.value);
            }}
          />
        </div>
      </fieldset>
      <div className="adm-acts">
        <button type="submit" className="btn btn-black" disabled={busy || !dirty}>
          {busy ? 'Saving...' : 'Save for the customer'}
        </button>
        {dirty ? (
          <button
            type="button"
            className="pt-link"
            disabled={busy}
            onClick={() => {
              setFlaws(saved.flaws);
              setBullet(saved.bullet);
            }}
          >
            Undo changes
          </button>
        ) : null}
        <span className={s.state}>{dirty ? 'Not saved yet' : any ? 'Saved' : ''}</span>
      </div>
      <Result said={said} />
    </form>
  );
}

function Upload({ job, kind }: { job: Job; kind: UploadKind }) {
  const { busy, said, run, send } = useSave(job.id);
  const { name, ext } = UPLOADS[kind];
  const has = job.has[kind];

  async function upload(file: File) {
    await run(
      async () => {
        const problem = fileProblem(kind, file, new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
        if (problem) throw new Error(problem);
        const supabase = createClient();
        if (!supabase) throw new Error('The database is not connected. Check it under Connections.');
        const path = uploadPath(job.userId, kind, file.name);
        // Some computers do not know the type of a Word file, and storage refuses a file without one
        const { error } = await supabase.storage.from('resumes').upload(path, new File([file], file.name, { type: MIME[ext] }), { upsert: false });
        if (error) throw new Error(`The upload did not work: ${error.message}. Check your internet and try again.`);
        await send('file', { kind, path });
      },
      () => ({ text: job.group === 'finished' ? 'Replaced. The customer gets the new file from now on. No email went out, so tell them yourself.' : 'Uploaded.' }),
    );
  }

  return (
    <div className={s.file}>
      <div className="field">
        <label htmlFor={`up-${kind}`}>{name}</label>
        <span className="adm-quiet" id={`up-${kind}-now`}>
          {busy ? 'Uploading...' : has ? 'Uploaded. Choose another file to replace it.' : `Nothing uploaded yet. Choose a .${ext} file, up to 5 MB.`}
        </span>
        <input
          id={`up-${kind}`}
          type="file"
          accept={`.${ext},${MIME[ext]}`}
          aria-describedby={`up-${kind}-now`}
          disabled={busy}
          onChange={async (e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (file) await upload(file);
            input.value = '';
          }}
        />
      </div>
      {has ? (
        <Download job={job} kind={kind}>
          Open the uploaded {ext === 'pdf' ? 'PDF' : 'Word file'}
        </Download>
      ) : null}
      <Result said={said} />
    </div>
  );
}

function Finish({ job, dirty, onDone }: { job: Job; dirty: boolean; onDone: () => void }) {
  const { busy, said, run, send } = useSave(job.id);
  const [emailed, setEmailed] = useState<boolean | null>(null);
  const done = job.group === 'finished';
  const mail = `mailto:${job.email}?subject=${encodeURIComponent('Your new resume is ready')}&body=${encodeURIComponent(`Hi ${job.name},\n\nYour rewritten resume is in your account: ${brand.url}/dashboard\n\nRead every line before you use it. If something is wrong or missing, tell us within 7 days and we will change it once, free.\n\n${brand.name}`)}`;

  async function finish() {
    const out = await run(
      () => send<{ emailed: boolean }>('ready', {}),
      (r) =>
        r.emailed
          ? { text: `Finished. The email to ${job.email} went out.` }
          : { text: 'Finished, but no email went out. Tell the customer yourself that their resume is ready.', bad: true },
    );
    if (!out) return;
    setEmailed(out.emailed);
    onDone();
  }

  return (
    <>
      {done ? (
        said ? null : <p>This rewrite is finished. You can still replace a file in step 3.</p>
      ) : (
        <>
          <p>
            {!job.has.resume
              ? 'Upload the finished PDF in step 3 first. Then you can finish.'
              : dirty
                ? 'Step 2 has changes that are not saved. Save or undo them first.'
                : `This marks the rewrite as finished and emails ${job.email || 'the customer'} that the files are in their account.`}
          </p>
          {job.has.resume && !job.has.docx ? <p>There is no Word file yet. This plan promises one.</p> : null}
          <button type="button" className="btn btn-black" disabled={busy || !job.has.resume || dirty} onClick={finish}>
            {busy ? 'Finishing...' : 'Finish and email the customer'}
          </button>
        </>
      )}
      <Result said={said} />
      {emailed === false && job.email ? (
        <a className="btn btn-ghost" href={mail}>
          Write the email yourself
        </a>
      ) : null}
    </>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`adm-sheet ${s.step}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** One customer's job, in the order the work is done. The page gives it a new key for each customer, so nothing typed can move to another one. */
export default function RewriteJob({ job: loaded }: { job: Job }) {
  // Shows as finished at once, also while the page is still loading the new list
  const [justDone, setJustDone] = useState(false);
  const job: Job = justDone ? { ...loaded, status: 'completed', group: 'finished', left: null } : loaded;
  const [dirty, setDirty] = useState(false);
  const rewrite = isRewrite(job.plan);
  const upkeep = !job.unpaid;
  const first = job.name.split(' ')[0];

  // Leaving with unsaved text asks first
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a || a.getAttribute('target') === '_blank' || !a.getAttribute('href')!.startsWith('/')) return;
      if (window.confirm('The problems you typed are not saved. Leave without saving?')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  const hello =
    job.group === 'finished' && !job.unpaid
      ? `Hi ${first}, your new resume is ready. It is in your account: ${brand.url}/dashboard`
      : `Hi ${first}, this is ${brand.name} about your order (${planMap[job.plan].name}). `;

  return (
    <div className={s.job}>
      <section className={`adm-sheet ${s.step}`}>
        <div className={s.top}>
          <div>
            <h2 className={s.name}>{job.name}</h2>
            <p className="adm-quiet">
              {planMap[job.plan].name}. {job.since}.
            </p>
          </div>
          {job.left !== null ? <span className={`status-pill ${job.left < 0 ? 'is-err' : 'is-soft'}`}>{dueText(job.left)}</span> : <span className="status-pill is-soft">{job.unpaid ?? (job.noResume && !justDone ? 'Waiting for resume' : null) ?? STATUS_TEXT[job.group === 'finished' ? 'completed' : job.status]}</span>}
        </div>
        {job.unpaid ? <p>This order {job.unpaid === 'Refunded' ? 'was refunded' : 'is not paid'}. There is no work to do, and nothing here can be changed.</p> : null}
        {upkeep && job.group !== 'finished' ? <Status job={job} /> : null}
      </section>

      <Step title="1. What the customer wants">
        <dl className={s.facts}>
          {job.facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div>
            <dt>Notes</dt>
            <dd>{job.notes || 'The customer left no notes.'}</dd>
          </div>
        </dl>
        <div className="adm-acts">
          {job.has.original ? (
            <Download job={job} kind="original" main>
              Download their resume
            </Download>
          ) : null}
          {(job.phone?.replace(/\D/g, '').length ?? 0) >= 10 ? (
            <a className="btn btn-ghost" href={whatsappUrl(hello, job.phone!)} target="_blank" rel="noopener noreferrer">
              Open WhatsApp
            </a>
          ) : null}
        </div>
        {job.has.original ? null : <p>There is no resume from this customer yet. Ask them to upload it in their account, under My details.</p>}
        {job.plan !== 'auto_apply_400' && job.readable ? (
          <div className={s.reads}>
            {/* The notes stay out: they have their own boxes in step 2 */}
            <Reads key={job.version} fulfillment={{ id: job.id, audit_notes: null } as FulfillmentRow} />
          </div>
        ) : null}
      </Step>

      {upkeep && job.plan !== 'auto_apply_400' ? (
        <>
          <Step title="2. Problems you found">
            <p>The customer sees these in their account after you save. Leave a box empty if you do not need it.</p>
            <Notes job={job} onDirty={setDirty} />
          </Step>
          <Step title={rewrite ? '3. Upload the finished files' : '3. Upload the report'}>
            <p>The customer can download a file as soon as it is uploaded.</p>
            <div className={s.files}>
              {rewrite ? (
                <>
                  <Upload job={job} kind="resume" />
                  <Upload job={job} kind="docx" />
                </>
              ) : null}
              {!rewrite || job.has.report ? <Upload job={job} kind="report" /> : null}
            </div>
          </Step>
          {job.plan === 'interview_bundle' ? (
            <Step title="LinkedIn headline and About">
              <p>Write both from their resume. They copy them into LinkedIn themselves. You can finish only when both are saved.</p>
              <RewriteLinkedIn job={job} />
            </Step>
          ) : null}
          <Step title={rewrite ? '4. Finish' : '4. Mark as finished'}>
            {rewrite ? <Finish job={job} dirty={dirty} onDone={() => setJustDone(true)} /> : <p>{job.group === 'finished' ? 'This check is finished.' : 'Set the status at the top to Finished. No email goes out for a free check, so tell the customer yourself.'}</p>}
          </Step>
        </>
      ) : null}

      {upkeep && includesApplying(job.plan) ? <RewriteApplying job={job} /> : null}
    </div>
  );
}
