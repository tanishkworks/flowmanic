import type { ReactNode } from 'react';

/** Nothing to show yet: an open envelope, what will appear here, and what to do now. */
export default function Empty({ title, children, level = 2 }: { title: string; children: ReactNode; level?: 2 | 3 }) {
  const Heading = level === 3 ? 'h3' : 'h2';
  return (
    <div className="pt-empty">
      <svg viewBox="0 0 132 100" aria-hidden="true">
        <path className="e-flap" d="M10 46L66 6l56 40z" />
        <path className="e-paper" d="M26 24h80v50H26z" />
        <path className="e-line" d="M40 38h40M40 52h52" />
        <path className="e-back" d="M10 92h112v7H10z" />
        <path className="e-front" d="M10 46l56 30 56-30v46H10z" />
      </svg>
      <Heading>{title}</Heading>
      {children}
    </div>
  );
}
