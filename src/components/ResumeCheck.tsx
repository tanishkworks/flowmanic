'use client';

import { track } from '@vercel/analytics';
import Link from 'next/link';
import { useId, useState, type ChangeEvent } from 'react';
import { checkResume, matchJobPost, readResume, type Level, type ResumeText } from '@/lib/resume-check';
import { brand, formatInr, planMap } from '@/config/brand';
import s from './ResumeCheck.module.css';

const PRICE = formatInr(planMap.resume_remake.priceInr);
const MAX_BYTES = 5 * 1024 * 1024;
const LABEL: Record<Level, string> = { fix: 'Fix this', look: 'Look at this', ok: 'Fine' };

export default function ResumeCheck({ checkoutOpen }: { checkoutOpen: boolean }) {
  const fileId = useId();
  const postId = useId();
  const [resume, setResume] = useState<ResumeText | null>(null);
  const [name, setName] = useState('');
  const [post, setPost] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setResume(null);
    setCopied(false);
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
      setResume(await readResume(file));
      setName(file.name);
      track('resume_check_finished');
    } catch {
      setError('We could not open this file. If it has a password, remove it. Otherwise export the resume again and retry.');
    } finally {
      setBusy(false);
    }
  }

  const findings = resume ? checkResume(resume) : [];
  const toFix = findings.filter((f) => f.level !== 'ok').length;

  async function copyFixes() {
    const list = findings
      .filter((f) => f.level !== 'ok')
      .map((f, i) => [`${i + 1}. ${f.title}`, f.detail, ...(f.examples ?? []).map((x) => `   "${x}"`)].join('\n'));
    try {
      await navigator.clipboard.writeText(list.join('\n\n'));
      setCopied(true);
    } catch {
      setError('Your browser did not allow copying. Select the list above and copy it instead.');
    }
  }
  const match = resume && post.trim() ? matchJobPost(resume.text, post) : null;

  return (
    <div className={s.root}>
      <div className={s.drop}>
        <label htmlFor={fileId} className="btn btn-black btn-lg">
          {busy ? 'Reading…' : resume ? 'Check another file' : 'Choose your resume'}
        </label>
        <input id={fileId} className={s.file} type="file" accept=".pdf,.docx" onChange={onFile} disabled={busy} />
        <p>PDF or Word, up to 5 MB. It is read inside your browser and never uploaded.</p>
      </div>

      <div aria-live="polite">
        {error ? <p className={s.error}>{error}</p> : null}
        {resume ? (
          <h2 className="h2">{toFix === 0 ? 'Nothing to fix here' : `${toFix} ${toFix === 1 ? 'thing' : 'things'} to look at`}</h2>
        ) : null}
      </div>

      {resume ? (
        <>
          <p className={s.name}>{name}</p>
          <ul className={s.list}>
            {findings.map((f) => (
              <li key={f.id} data-level={f.level}>
                <span className={s.tag}>{LABEL[f.level]}</span>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.detail}</p>
                  {f.examples?.map((x) => <blockquote key={x}>{x}</blockquote>)}
                </div>
              </li>
            ))}
          </ul>

          <section className={s.block}>
            <h3>Compare it with a job post</h3>
            <label htmlFor={postId}>Paste the full job post. We look for about 150 common skills in it.</label>
            <textarea id={postId} rows={6} value={post} onChange={(e) => setPost(e.target.value)} />
            {match ? (
              match.found.length + match.missing.length === 0 ? (
                <p>We did not recognise any skills in that post. Paste the part that lists the requirements.</p>
              ) : (
                <div className={s.match}>
                  <p>
                    <strong>In the post and in your resume:</strong> {match.found.join(', ') || 'none'}
                  </p>
                  <p>
                    <strong>In the post, missing from your resume:</strong> {match.missing.join(', ') || 'none'}
                  </p>
                  {match.missing.length ? <p>Add a missing skill only if you really have it.</p> : null}
                </div>
              )
            ) : null}
          </section>

          <section className={s.block}>
            <h3>The text inside your file</h3>
            <p>If this is jumbled or has gaps, hiring software may see the same thing. Different software reads files differently.</p>
            <pre tabIndex={0}>{resume.text || 'No text found.'}</pre>
          </section>

          <section className={s.offer}>
            {toFix > 0 ? (
              <p>
                <button type="button" className="btn btn-ghost" onClick={copyFixes}>
                  {copied ? 'Copied' : 'Copy my fix list'}
                </button>
              </p>
            ) : null}
            <h3>{toFix === 0 ? 'You may not need us' : 'Fix it yourself, or have it rewritten'}</h3>
            <p>
              {toFix === 0
                ? `This check covers layout and basic wording. If you want each line rewritten for one role, the full rewrite is ${PRICE}.`
                : `Everything above can be fixed for free in Word. If you would rather not, we rewrite the whole resume for one role for ${PRICE}, within 48 hours of your payment being confirmed.`}
            </p>
            {checkoutOpen ? (
              <Link className="btn btn-black" href="/checkout/resume_remake" onClick={() => track('rewrite_button_pressed')}>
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
        </>
      ) : null}
    </div>
  );
}
