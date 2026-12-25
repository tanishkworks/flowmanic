'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAIL_LIMITS, readMail } from '@/lib/admin/customers';
import s from './customers.module.css';

interface Props {
  id: string;
  to: string;
  replyTo: string;
  signoff: string;
  canSend: boolean;
}
type Result = { good: boolean; text: string } | null;

/** Write, then read it once more, then send. Nothing goes out before the button in the last step. */
export default function CustomerEmail({ id, to, replyTo, signoff, canSend }: Props) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState<{ subject: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => preview.current?.focus(), [checking]);

  const mailto = `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;

  function check(e: FormEvent) {
    e.preventDefault();
    const mail = readMail({ subject, message });
    if ('error' in mail) return setResult({ good: false, text: mail.error });
    setResult(null);
    setChecking(mail);
  }

  async function send() {
    if (!checking || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/admin/customers/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, ...checking }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.sent === true) {
        setResult({ good: true, text: `Your email to ${to} was sent.` });
        setChecking(null);
        setSubject('');
        setMessage('');
      } else if (res.ok) {
        setResult({ good: false, text: 'The email did not go out. Use the link below to send it from your own email app.' });
      } else {
        setResult({ good: false, text: out.error || 'The email did not go out. Please try again.' });
      }
    } catch {
      setResult({ good: false, text: 'The connection broke, so we do not know if the email went out. Check your Resend account before you send it again.' });
    }
    setBusy(false);
  }

  return (
    <div className={s.write}>
      {!canSend && (
        <p className="notice-box">The site cannot send emails yet. Write here, then open the email in your own email app. You can set up sending in Connections.</p>
      )}
      {checking ? (
        <div className={s.preview}>
          <h3 ref={preview} tabIndex={-1}>
            Read it once more
          </h3>
          <dl className={s.facts}>
            <div>
              <dt>To</dt>
              <dd>{to}</dd>
            </div>
            <div>
              <dt>Replies go to</dt>
              <dd>{replyTo}</dd>
            </div>
            <div>
              <dt>Subject</dt>
              <dd>{checking.subject}</dd>
            </div>
          </dl>
          <p className={s.letter}>{`${checking.message}\n\nQuestions? Reply to this email.\n${signoff}`}</p>
          <div className="adm-acts">
            {canSend && (
              <button type="button" className="btn btn-black" onClick={send} disabled={busy}>
                {busy ? 'Sending' : 'Send this email'}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => (setChecking(null), setResult(null))} disabled={busy}>
              Change it
            </button>
          </div>
        </div>
      ) : (
        <form className={s.write} onSubmit={check} noValidate>
          <div className="field">
            <label htmlFor="mail-subject">Subject</label>
            <input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={MAIL_LIMITS.subject} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="mail-message">Message</label>
            <textarea id="mail-message" rows={9} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={MAIL_LIMITS.message} aria-describedby="mail-count" />
            <small id="mail-count" className="adm-quiet">
              {message.length.toLocaleString('en-IN')} of {MAIL_LIMITS.message.toLocaleString('en-IN')} letters
            </small>
          </div>
          <div className="adm-acts">
            <button type="submit" className="btn btn-black">
              Preview the email
            </button>
            <span className="adm-quiet">Nothing is sent yet.</span>
          </div>
        </form>
      )}
      <div aria-live="polite">{result && <p className={`notice-box${result.good ? '' : ' is-err'}`}>{result.text}</p>}</div>
      <a className="pt-link" href={mailto}>
        Open in your own email app
      </a>
    </div>
  );
}
