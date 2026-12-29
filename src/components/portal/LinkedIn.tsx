'use client';

import { useState } from 'react';
import type { AuditNotes } from '@/lib/supabase/types';

function Text({ title, where, text }: { title: string; where: string; text: string }) {
  const [said, setSaid] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid('Copied');
    } catch {
      setSaid('Your browser blocked copying. Press and hold the text to copy it.');
    }
    setTimeout(() => setSaid(''), 4000);
  }
  return (
    <section>
      <h4>{title}</h4>
      <p className="pt-hint">{where}</p>
      <p className="pt-linkedin">{text}</p>
      <button type="button" className="pt-btn-sm" onClick={copy}>
        Copy<span className="sr-only"> {title}</span>
      </button>{' '}
      <span role="status">{said}</span>
    </section>
  );
}

/** The new LinkedIn text. The customer pastes it in, because we never ask for a password. */
export default function LinkedIn({ notes }: { notes: AuditNotes | null | undefined }) {
  if (!notes?.linkedin_headline && !notes?.linkedin_about) return null;
  return (
    <div className="pt-reads">
      {notes.linkedin_headline ? <Text title="Your LinkedIn headline" where="On your LinkedIn profile, press the pencil beside your name and paste it under Headline." text={notes.linkedin_headline} /> : null}
      {notes.linkedin_about ? <Text title="Your LinkedIn About" where="On your LinkedIn profile, press the pencil beside About and paste it." text={notes.linkedin_about} /> : null}
    </div>
  );
}
