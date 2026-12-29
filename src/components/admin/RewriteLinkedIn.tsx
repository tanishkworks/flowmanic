'use client';

import { useState } from 'react';
import { LINKEDIN } from '@/lib/admin/rewrites';
import { Result, useSave } from './RewriteSave';
import type { Job } from './RewriteTypes';
import s from './rewrites.module.css';

/** The LinkedIn headline and About, for plans that include them. */
export default function RewriteLinkedIn({ job }: { job: Job }) {
  const { busy, said, run, send, clear } = useSave(job.id);
  const [headline, setHeadline] = useState(job.linkedin.headline);
  const [about, setAbout] = useState(job.linkedin.about);
  const dirty = headline.trim() !== job.linkedin.headline || about.trim() !== job.linkedin.about;
  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => send('update', { linkedin: { headline, about } }), () => ({ text: 'Saved. The customer can see this now.' }));
      }}
    >
      <fieldset className={s.form} disabled={busy}>
        <legend className="sr-only">LinkedIn text</legend>
        <div className="field">
          <label htmlFor="li-head">Headline, {headline.trim().length} of {LINKEDIN.headline} letters</label>
          <textarea id="li-head" className={s.short} maxLength={LINKEDIN.headline} value={headline} onChange={(e) => (clear(), setHeadline(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="li-about">About, {about.trim().length} of {LINKEDIN.about} letters</label>
          <textarea id="li-about" rows={10} maxLength={LINKEDIN.about} value={about} onChange={(e) => (clear(), setAbout(e.target.value))} />
        </div>
      </fieldset>
      <div className="adm-acts">
        <button type="submit" className="btn btn-black" disabled={busy || !dirty}>
          {busy ? 'Saving...' : 'Save for the customer'}
        </button>
      </div>
      <Result said={said} />
    </form>
  );
}
