/** An email as it was written. Plain text only, so nothing inside it can run or load. */
export default function Letter({ to, subject, body }: { to: string | null; subject: string | null; body: string | null }) {
  return (
    <div className="pt-letter">
      {to ? (
        <p className="pt-letter-to">
          <span>To</span> {to}
        </p>
      ) : null}
      <p className="pt-letter-subject">{subject || 'No subject'}</p>
      <div className="pt-letter-body">{body || 'This email has no text.'}</div>
    </div>
  );
}
