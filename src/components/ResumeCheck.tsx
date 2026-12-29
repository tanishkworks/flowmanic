'use client';

import { track } from '@vercel/analytics';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { betterLines, checkResume, matchJob, openResume, rowsOf, type DrawPage, type Finding, type Group, type OpenedResume, type Report, type Row } from '@/lib/resume-check';
import { keepResume, takeResume } from '@/lib/resume-check/keep';
import { count } from '@/lib/count';
import { applicationsOpen, brand, formatInr, mainPlan } from '@/config/brand';
import s from './ResumeCheck.module.css';

/** The new plan's price depends on how many people bought it, so here it is only named. */
const OFFER = applicationsOpen ? 'the resume, LinkedIn and jobs plan' : `the full rewrite, ${formatInr(mainPlan.priceInr)}`;
const MAX_BYTES = 5 * 1024 * 1024;
const SAMPLE = '/sample-resume.pdf';
const GROUP_TITLE: Record<Group, string> = { reading: 'Reading the file', details: 'Finding your details', wording: 'Wording' };

function verdict(r: Report): string {
  const urgent = r.findings.some((f) => f.level === 'fix');
  if (r.score >= 85 && !urgent) return r.findings.every((f) => f.level === 'ok') ? 'No problems found in our checks' : 'In good shape';
  if (r.score >= 70) return 'Close. Fix the points below';
  if (r.score >= 45) return 'Needs work before you apply';
  return 'Do not send this one yet';
}

/** Set in this tab when someone goes off to sign in, so coming back with the Back button shows their result again */
const LEFT = 'fm_check_left';

/** Saves the score or the contact answer. Returns the saved answer, 'out' when nobody is signed in, or null when it failed. */
async function saveLead(body: { score?: number; contact?: boolean }): Promise<boolean | 'out' | null> {
  try {
    const res = await fetch('/api/resume-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 401) return 'out';
    return res.ok ? ((await res.json()) as { contact: boolean }).contact : null;
  } catch {
    return null;
  }
}

export default function ResumeCheck({ checkoutOpen, signIn }: { checkoutOpen: boolean; signIn: boolean }) {
  const fileId = useId();
  const [opened, setOpened] = useState<OpenedResume | null>(null);
  const [name, setName] = useState('');
  const [before, setBefore] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const file = useRef<{ name: string; bytes: ArrayBuffer } | null>(null);
  const [sample, setSample] = useState(false);
  /** Unknown until the browser has looked for a sign-in. With sign-in switched off, everything is open to everyone. */
  const [signedIn, setSignedIn] = useState<boolean | null>(signIn ? null : true);
  const [contact, setContact] = useState(false);
  const started = useRef(false);
  const report = useMemo(() => (opened ? checkResume(opened.resume) : null), [opened]);

  const read = useCallback(async (bytes: ArrayBuffer, fileName: string) => {
    // The reader may use up the bytes it is given, so it gets its own copy
    const next = await openResume(new Uint8Array(bytes.slice(0)), fileName);
    file.current = { name: fileName, bytes };
    return next;
  }, []);

  // On arrival: is someone signed in, and did they leave a resume here on their way to sign in?
  useEffect(() => {
    if (!signIn || started.current) return;
    started.current = true;
    (async () => {
      const { createClient } = await import('@/lib/supabase/client');
      const session = await createClient()?.auth.getSession().catch(() => null);
      const inside = Boolean(session?.data.session);
      setSignedIn(inside);
      const left = sessionStorage.getItem(LEFT);
      sessionStorage.removeItem(LEFT);
      // Not signed in and not coming back: this may be another person on a shared computer, so nothing is shown
      const kept = await takeResume(!inside && !left);
      if (!kept) return;
      setBusy(true);
      const next = await read(kept.bytes, kept.name);
      setContact(kept.contact);
      setSample(false);
      setName(kept.name);
      setOpened(next);
      if (!inside) return;
      count('check_unlocked');
      const result = checkResume(next.resume);
      void save({ score: result.score, ...(kept.contact && { contact: true }) });
    })()
      .catch(() => setSignedIn((x) => x ?? false))
      .finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signIn, read]);

  async function save(body: { score?: number; contact?: boolean }): Promise<boolean> {
    const saved = await saveLead(body);
    if (saved === 'out') setSignedIn(false);
    if (typeof saved === 'boolean') setContact(saved);
    return typeof saved === 'boolean';
  }

  async function unlock(to: 'signup' | 'login') {
    count('check_unlock_pressed');
    if (file.current) await keepResume({ ...file.current, contact });
    try {
      sessionStorage.setItem(LEFT, '1');
    } catch {
      /* only the Back button loses out */
    }
    router.push(`/${to}?next=/resume-check`);
  }

  async function check(file: File, sample = false) {
    setError('');
    if (!/\.(pdf|docx)$/i.test(file.name)) {
      setError('Please choose a PDF or a .docx Word file. For an old .doc file, open it in Word and save it as .docx first.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('This file is over 5 MB. Export a smaller version and try again.');
      return;
    }
    setBusy(true);
    try {
      const next = await read(await file.arrayBuffer(), file.name);
      setBefore(report && name !== 'Sample resume' && !sample ? report.score : null);
      setSample(sample);
      setOpened(next);
      setName(sample ? 'Sample resume' : file.name);
      setActive(null);
      count(sample ? 'resume_check_sample' : 'resume_check_finished');
      if (signIn && signedIn && !sample) void save({ score: checkResume(next.resume).score });
    } catch {
      setError('We could not open this file. If it has a password, remove it. Otherwise export the resume again and retry.');
    } finally {
      setBusy(false);
    }
  }

  async function trySample() {
    setBusy(true);
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error();
      await check(new File([await res.blob()], 'sample-resume.pdf'), true);
    } catch {
      setBusy(false);
      setError('The sample did not load. Please try again, or choose your own file.');
    }
  }

  useEffect(() => {
    if (opened) results.current?.focus({ preventScroll: true });
    if (opened) results.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [opened]);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) void check(file);
  }

  return (
    <div className={s.root}>
      <div
        className={s.drop}
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <div className={s.dropRow}>
          <label htmlFor={fileId} className="btn btn-black btn-lg">
            {busy ? 'Reading…' : opened ? 'Check another file' : 'Choose your resume'}
          </label>
          <input
            id={fileId}
            className={s.file}
            type="file"
            accept=".pdf,.docx"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void check(file);
            }}
          />
          {opened ? null : (
            <button type="button" className={s.link} onClick={trySample} disabled={busy}>
              Try it with a sample resume
            </button>
          )}
        </div>
        <p>
          <span className={s.wide}>Or drop the file here. </span>PDF or Word, up to 5 MB. It is read inside your browser and never uploaded.
          {signIn && signedIn && !opened ? ' You are signed in, so you will see the full result.' : ''}
        </p>
      </div>

      <div aria-live="polite">{error ? <p className={s.error}>{error}</p> : null}</div>

      {opened && report ? (
        <div ref={results} tabIndex={-1} className={s.results}>
          <ScoreSheet report={report} name={name} before={before} />
          {report.findings[0]?.id === 'no-text' ? (
            <section className={s.sheet}>
              <h2>{report.findings[0].title}</h2>
              <p>{report.findings[0].detail}</p>
            </section>
          ) : !signedIn && !sample ? (
            <Preview opened={opened} report={report} contact={contact} setContact={setContact} unlock={unlock} />
          ) : (
            <Full key={`${name}${opened.resume.file?.bytes}`} opened={opened} report={report} active={active} setActive={setActive} />
          )}
          {signIn && signedIn && !sample ? <ContactSheet contact={contact} save={(yes) => save({ contact: yes })} /> : null}
          {sample && signIn ? <p className={s.sampleNote}>This is a made-up resume, shown in full. Choose your own above to get your score.</p> : null}
          <Offer report={report} checkoutOpen={checkoutOpen} />
        </div>
      ) : null}
    </div>
  );
}

function ScoreSheet({ report, name, before }: { report: Report; name: string; before: number | null }) {
  const change = before === null ? 0 : report.score - before;
  return (
    <section className={`${s.sheet} ${s.score}`} aria-label="Score">
      <div>
        <p className={s.fileName}>{name}</p>
        <p className={s.big}>
          <strong>{report.score}</strong>
          <span> out of 100</span>
        </p>
        <h2>{verdict(report)}</h2>
        {change ? <p className={s.change}>{change > 0 ? `Up ${change} from your last file` : `Down ${-change} from your last file`}</p> : null}
      </div>
      <div>
        <ul className={s.bars}>
          {report.groups.map((g) => (
            <li key={g.id}>
              <span>{g.name}</span>
              <b>
                {g.got} of {g.points}
              </b>
              <i>
                <i style={{ width: `${(g.got / g.points) * 100}%` }} data-low={g.got / g.points < 0.7 || undefined} />
              </i>
            </li>
          ))}
        </ul>
        <p className={s.small}>
          This is our own score. It adds up the checks on this page and nothing else. Employers never see it, and their
          software may work differently.
        </p>
      </div>
    </section>
  );
}

/** What everyone sees: two of their own lines made better, and what signing in opens. */
function Preview({ opened, report, contact, setContact, unlock }: { opened: OpenedResume; report: Report; contact: boolean; setContact: (yes: boolean) => void; unlock: (to: 'signup' | 'login') => Promise<void> }) {
  const lines = useMemo(() => betterLines(opened.resume, report), [opened, report]);
  const todo = report.findings.filter((f) => f.level !== 'ok');
  const [going, setGoing] = useState(false);
  const first = todo[0];
  const go = (to: 'signup' | 'login') => {
    setGoing(true);
    void unlock(to);
  };
  return (
    <div className={s.pair}>
      <section className={s.sheet}>
        {lines.length ? (
          <>
            <h2>{lines.length === 1 ? 'One of your lines, rewritten' : 'Two of your lines, rewritten'}</h2>
            <p>Fill each orange gap with a true fact. Only you know it, and an interviewer may ask.</p>
            <ol className={s.better}>
              {lines.map((l) => (
                <li key={l.before}>
                  <h3>Now</h3>
                  <p>{l.before}</p>
                  <h3>Better</h3>
                  <p>{l.after.map((p, i) => (typeof p === 'string' ? p : <mark key={i}>{p.gap}</mark>))}</p>
                </li>
              ))}
            </ol>
          </>
        ) : first ? (
          <>
            <h2>Your biggest fix</h2>
            <h3>{first.title}</h3>
            <p>{first.detail}</p>
            {first.examples?.map((x) => <blockquote key={x}>{x}</blockquote>)}
          </>
        ) : (
          <>
            <h2>Nothing to fix here</h2>
            <p>We found no problems in our checks. Compare it with a job post before you send it.</p>
          </>
        )}
      </section>
      <section className={`${s.sheet} ${s.lock}`}>
        <h2>{todo.length > 1 ? `Sign in to see all ${todo.length} things to fix` : 'Sign in to see the full result'}</h2>
        <ul>
          {todo.length ? <li>Every problem, biggest first, with the points it costs you</li> : null}
          <li>Your own page with the lines marked</li>
          <li>Which skills in any job post you are missing</li>
          <li>What hiring software fills in about you</li>
        </ul>
        <ContactTick checked={contact} onChange={setContact} />
        <div className={s.lockRow}>
          <button type="button" className="btn btn-black btn-lg" disabled={going} onClick={() => go('signup')}>
            {going ? 'Opening…' : 'Unlock it free'}
          </button>
          <button type="button" className={s.link} disabled={going} onClick={() => go('login')}>
            I have an account
          </button>
        </div>
        <p className={s.small}>
          We save your name, email and score. Your resume stays on this device. <Link href="/privacy">Privacy policy</Link>
        </p>
      </section>
    </div>
  );
}

function ContactTick({ checked, onChange, disabled }: { checked: boolean; onChange: (yes: boolean) => void; disabled?: boolean }) {
  return (
    <label className={s.tick}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        Flowmanic may email or WhatsApp me about jobs, resume help and offers. <small>Optional. You get the full result either way.</small>
      </span>
    </label>
  );
}

/** Taking permission back is as easy as giving it. */
function ContactSheet({ contact, save }: { contact: boolean; save: (yes: boolean) => Promise<boolean> }) {
  const [state, setState] = useState<'' | 'busy' | 'done' | 'no'>('');
  return (
    <section className={s.sheet} aria-label="Hearing from us">
      <ContactTick
        checked={contact}
        disabled={state === 'busy'}
        onChange={async (yes) => {
          setState('busy');
          setState((await save(yes)) ? 'done' : 'no');
        }}
      />
      <p className={s.small} role="status">
        {state === 'done' ? (contact ? 'Saved. Untick it any time to stop.' : 'Saved. We will not contact you about offers.') : state === 'no' ? 'That was not saved. Please try again.' : ''}
      </p>
    </section>
  );
}

function Full({ opened, report, active, setActive }: { opened: OpenedResume; report: Report; active: string | null; setActive: (id: string | null) => void }) {
  const { resume, draw } = opened;
  const rows = useMemo(() => rowsOf(resume), [resume]);
  const todo = report.findings.filter((f) => f.level !== 'ok');
  const fine = report.findings.filter((f) => f.level === 'ok');
  const marked = todo.filter((f) => f.rows?.length);
  const page = useRef<HTMLDivElement>(null);

  function show(id: string) {
    setActive(id);
    const view = page.current;
    const mark = view?.querySelector<HTMLElement>(`[data-find="${id}"]`);
    if (!view || !mark) return;
    const box = view.getBoundingClientRect();
    if (getComputedStyle(view).overflowY === 'auto') view.scrollTo({ top: view.scrollTop + mark.getBoundingClientRect().top - box.top - 120, behavior: 'smooth' });
    else mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  return (
    <>
      <div className={s.pair}>
        <section className={s.sheet}>
          <h2>{todo.length ? `${todo.length} ${todo.length === 1 ? 'thing' : 'things'} to fix, biggest first` : 'Nothing to fix here'}</h2>
          {todo.length ? null : <p>We found no problems in our checks. Compare it with a job post below before you send it.</p>}
          <ol className={s.list}>
            {todo.map((f) => (
              <FindingItem key={f.id} f={f} mark={marked.indexOf(f) + 1} on={active === f.id} show={show} />
            ))}
          </ol>
          {todo.length ? <CopyList todo={todo} /> : null}
        </section>
        <section className={s.pageSide} aria-label="Your resume, marked">
          <div className={s.pageScroll} ref={page} data-lenis-prevent>
            <MarkedPage rows={rows} draw={draw} pages={Math.min(resume.pages ?? 1, 3)} marked={marked} active={active} />
          </div>
          <p className={s.small}>
            {marked.length ? 'Orange marks the lines we mean. The numbers match the list.' : 'No single line needs a mark.'}
            {draw ? '' : ' Word files show here as plain text.'}
          </p>
        </section>
      </div>

      <JobSheet opened={opened} />
      <FormSheet report={report} />

      <section className={s.sheet}>
        <details className={s.more}>
          <summary>
            {fine.length} {fine.length === 1 ? 'check' : 'checks'} passed
          </summary>
          {(Object.keys(GROUP_TITLE) as Group[]).map((g) => {
            const own = fine.filter((f) => f.group === g);
            return own.length ? (
              <div key={g} className={s.passed}>
                <h3>{GROUP_TITLE[g]}</h3>
                <ul>
                  {own.map((f) => (
                    <li key={f.id}>
                      <b>{f.title}</b> <span>{f.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null;
          })}
        </details>
        <details className={s.more}>
          <summary>The raw text inside your file</summary>
          <p>If this is jumbled or has gaps, hiring software may see the same thing.</p>
          <pre tabIndex={0} data-lenis-prevent>{resume.text || 'No text found.'}</pre>
        </details>
      </section>
    </>
  );
}

function FindingItem({ f, mark, on, show }: { f: Finding; mark: number; on: boolean; show: (id: string) => void }) {
  const gain = Math.round(f.points - f.got);
  return (
    <li data-level={f.level} data-on={on || undefined}>
      <div className={s.itemHead}>
        <h3>{f.title}</h3>
        <span className={s.gain}>{gain > 0 ? `+${gain}` : 'under 1'}<span className="sr-only"> points if fixed</span></span>
      </div>
      <p>{f.detail}</p>
      {f.examples?.map((x) => <blockquote key={x}>{x}</blockquote>)}
      {mark ? (
        <button type="button" className={s.showBtn} onClick={() => show(f.id)}>
          <span>{mark}</span> Show on my resume
        </button>
      ) : null}
    </li>
  );
}

/** The resume as it looks, with a highlighter over the lines the list talks about. */
function MarkedPage({ rows, draw, pages, marked, active }: { rows: Row[]; draw?: DrawPage; pages: number; marked: Finding[]; active: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!draw || failed) {
    return (
      <div className={s.textPage}>
        {rows.map((r, i) => {
          const f = marked.find((m) => m.id === active && m.rows?.includes(i)) ?? marked.find((m) => m.rows?.includes(i));
          return (
            <p key={i} data-find={f?.id} data-on={(f && f.id === active) || undefined}>
              {f && f.rows?.[0] === i ? <b className={s.badge}>{marked.indexOf(f) + 1}</b> : null}
              {f ? <mark>{r.text}</mark> : r.text}
            </p>
          );
        })}
      </div>
    );
  }
  return (
    <>
      {Array.from({ length: pages }, (_, i) => (
        <DrawnPage key={i} n={i + 1} rows={rows} draw={draw} marked={marked} active={active} onFail={() => setFailed(true)} />
      ))}
    </>
  );
}

function DrawnPage({ n, rows, draw, marked, active, onFail }: { n: number; rows: Row[]; draw: DrawPage; marked: Finding[]; active: string | null; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scale, setScale] = useState(0);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let gone = false;
    const el = canvas.current;
    const width = box.current?.clientWidth;
    if (!el || !width) return;
    // Drawn off the page first, because React runs effects twice while developing and two drawings on one canvas clash
    const paper = document.createElement('canvas');
    draw(n, paper, width)
      .then((r) => {
        if (gone) return;
        el.width = paper.width;
        el.height = paper.height;
        el.getContext('2d')?.drawImage(paper, 0, 0);
        setScale(r.scale / width);
      })
      .catch(() => !gone && fail.current());
    return () => {
      gone = true;
    };
  }, [draw, n]);

  return (
    <div className={s.drawn} ref={box}>
      <canvas ref={canvas} role="img" aria-label={`Page ${n} of your resume`} />
      {/* Places are shares of the page width, so the marks stay right when the window changes size */}
      {scale
        ? marked.flatMap((f, k) =>
            (f.rows ?? []).map((i, at) => {
              const r = rows[i];
              if (!r || r.page !== n || r.x === undefined || r.y === undefined) return null;
              const size = r.size ?? 10;
              const unit = (pt: number) => `${pt * scale * 100}cqw`;
              return (
                <span key={`${f.id}${i}`} className={s.mark} data-find={f.id} data-on={f.id === active || undefined} style={{ left: unit(r.x - 3), top: unit(r.y - size * 0.95), width: unit((r.w ?? 40) + 6), height: unit(size * 1.35) }}>
                  {at === 0 ? <b className={s.badge} style={{ left: `calc(-1 * min(22px, ${unit(Math.max(r.x - 3, 0))}))` }}>{k + 1}</b> : null}
                </span>
              );
            }),
          )
        : null}
    </div>
  );
}

function CopyList({ todo }: { todo: Finding[] }) {
  const [state, setState] = useState<'' | 'done' | 'no'>('');
  async function copy() {
    const text = todo.map((f, i) => [`${i + 1}. ${f.title}`, f.detail, ...(f.examples ?? []).map((x) => `   "${x}"`)].join('\n')).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('no');
    }
  }
  return (
    <p className={s.copy}>
      <button type="button" className="btn btn-ghost" onClick={copy}>
        {state === 'done' ? 'Copied' : 'Copy this list'}
      </button>
      {state === 'no' ? <span role="status">Your browser did not allow copying. Select the list and copy it instead.</span> : null}
    </p>
  );
}

function JobSheet({ opened }: { opened: OpenedResume }) {
  const postId = useId();
  const [post, setPost] = useState('');
  const late = useDeferredValue(post);
  const counted = useRef(false);
  const m = useMemo(() => (late.trim().length > 20 ? matchJob(opened.resume, late) : null), [late, opened]);
  const missing = m?.skills.filter((x) => !x.where) ?? [];
  const has = m?.skills.filter((x) => x.where) ?? [];
  const listed = has.filter((x) => x.where === 'listed' && !x.extra);

  useEffect(() => {
    if (!m || counted.current) return;
    counted.current = true;
    count('job_match_used');
  }, [m]);

  return (
    <section className={s.sheet}>
      <h2>Compare it with a job post</h2>
      <div className={s.job}>
        <div>
          <label htmlFor={postId}>Paste the whole job post, title included.</label>
          <textarea id={postId} rows={m ? 12 : 7} value={post} onChange={(e) => setPost(e.target.value)} data-lenis-prevent />
        </div>
        <div aria-live="polite">
          {!m ? (
            <p className={s.quiet}>You will see how many of its skills your resume names, which are missing, and whether the job is right for your experience at all.</p>
          ) : (
            <>
              {m.percent === null ? (
                <p>We did not recognise any skills in that post. Paste the part that lists the requirements.</p>
              ) : (
                <p className={s.big}>
                  <strong>{m.percent}%</strong>
                  <span>
                    {' '}
                    of the skills, {has.length} of {m.skills.length}
                  </span>
                </p>
              )}
              {missing.length ? (
                <>
                  <h3>Missing from your resume</h3>
                  <ul className={s.chips}>
                    {missing.map((x) => (
                      <li key={x.name} data-missing>
                        {x.name}
                        {x.asked > 1 ? <span> named {x.asked} times</span> : x.extra ? <span> nice to have</span> : null}
                      </li>
                    ))}
                  </ul>
                  <p className={s.small}>Add a skill only if you really have it. You will be asked about it.</p>
                </>
              ) : null}
              {has.length ? (
                <>
                  <h3>Already there</h3>
                  <ul className={s.chips}>
                    {has.map((x) => (
                      <li key={x.name}>{x.name}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              <ul className={s.notes}>
                {listed.length ? (
                  <li>
                    {listed.slice(0, 4).map((x) => x.name).join(', ')} {listed.length === 1 ? 'is' : 'are'} only in your skills list. Name {listed.length === 1 ? 'it' : 'them'} in a project
                    or job too, so a person can see you used {listed.length === 1 ? 'it' : 'them'}.
                  </li>
                ) : null}
                {m.general.length ? (
                  <li>
                    The post also asks for {m.general.slice(0, 4).join(', ').toLowerCase().replace('english', 'English')}. We do not count these. Writing the word proves nothing, so show it with something you did.
                  </li>
                ) : null}
                {m.years ? (
                  <li>
                    The post asks for {m.years} {m.years === 1 ? 'year' : 'years'} of experience or more. {m.years >= 2 ? 'If you have much less, a better resume will not close that gap. Look for posts that ask for what you have.' : 'Internships may count, so give their dates.'}
                  </li>
                ) : null}
                {m.degree && !m.degree.found ? <li>It mentions {m.degree.asked}. We did not find one in your resume.</li> : null}
                {m.title && !m.title.found ? <li>The job title “{m.title.text}” is not in your resume. If it fits you, put it under your name.</li> : null}
                {m.others.length ? <li>Other names in the post that your resume does not have: {m.others.join(', ')}. Some may be the company&rsquo;s own words.</li> : null}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** What a hiring system would put in its form, so a person can see at once what it got wrong. */
function FormSheet({ report }: { report: Report }) {
  const p = report.profile;
  const fields: [string, string | null][] = [
    ['Name', p.name],
    ['Email', p.email],
    ['Phone', p.phone],
    ['City', p.city],
    ['Links', p.links.join('\n') || null],
    ['Education', p.education.map((e) => [e.title, e.year, e.marks].filter(Boolean).join(', ')).join('\n') || null],
    ['Experience', p.experience.map((e) => [e.title, e.dates].filter(Boolean).join(', ')).join('\n') || null],
    ['Projects', p.projects.map((e) => [e.title, e.dates].filter(Boolean).join(', ')).join('\n') || null],
    ['Skills', p.skills.join(', ') || null],
  ];
  // A fresher may have only projects. But work under a heading software does not know is a real miss.
  const lost = report.findings.some((f) => f.id === 'odd-headings') && !p.experience.length;
  const optional = new Set(['Links', p.experience.length ? 'Projects' : lost ? '' : 'Experience']);
  return (
    <section className={s.sheet}>
      <h2>What software can fill in about you</h2>
      <p>
        Many hiring systems read your resume and fill in a form like this one. We did the same with our own reader. If something
        here is wrong or empty, another system may get it wrong too.
      </p>
      <dl className={s.form}>
        {fields.map(([k, v]) => (
          <div key={k} data-empty={(!v && !optional.has(k)) || undefined}>
            <dt>{k}</dt>
            <dd>{v ?? 'Not found'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Offer({ report, checkoutOpen }: { report: Report; checkoutOpen: boolean }) {
  const clean = report.findings.every((f) => f.level === 'ok');
  return (
    <section className={`${s.sheet} ${s.offer}`}>
      <h2>{clean ? 'You may not need us' : 'Fix it yourself, or have it rewritten'}</h2>
      <p>
        {clean
          ? `These checks cover layout, details and basic wording. If you want each line rewritten for one role, that is ${OFFER}.`
          : `You can fix all of it yourself in Word for free, then check it here again. If you would rather not, we do it for you within 48 hours of your payment being confirmed. That is ${OFFER}.`}
      </p>
      {checkoutOpen ? (
        <Link className="btn btn-black" href={`/checkout/${mainPlan.slug}`} onClick={() => count('rewrite_button_pressed')}>
          Get my resume rewritten
        </Link>
      ) : (
        <>
          <p>Orders are not open yet, so you cannot pay today. We can email you once when they open.</p>
          <a
            className="btn btn-black"
            href={`mailto:${brand.supportEmail}?subject=${encodeURIComponent('Tell me when the resume rewrite opens')}&body=${encodeURIComponent('Please email me when I can order the resume rewrite. The role I want: ')}`}
            onClick={() => track('rewrite_notify_pressed')}
          >
            Tell me when it opens
          </a>
        </>
      )}
    </section>
  );
}
