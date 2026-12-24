'use client';

import { useState, type KeyboardEvent } from 'react';

interface TagInputProps {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  values: string[];
  suggestions?: string[];
  max: number;
  onChange: (values: string[]) => void;
}

/** A list the customer builds one item at a time. Text left in the box is added when they move on, so nothing typed is lost. */
export default function TagInput({ id, label, hint, placeholder, values, suggestions = [], max, onChange }: TagInputProps) {
  const [draft, setDraft] = useState('');

  function add(raw: string) {
    const next = [...values];
    for (const part of raw.split(',')) {
      const t = part.trim();
      if (t && next.length < max && !next.some((v) => v.toLowerCase() === t.toLowerCase())) next.push(t);
    }
    setDraft('');
    if (next.length !== values.length) onChange(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if ((e.key === 'Enter' || e.key === ',') && draft.trim() && !e.nativeEvent.isComposing) {
      e.preventDefault();
      add(draft);
    }
  }

  const left = suggestions.filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()));

  return (
    <div className="field full">
      <label htmlFor={id}>{label}</label>
      {hint ? (
        <p className="pt-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {values.length ? (
        <ul className="pt-tags" aria-label={label}>
          {values.map((v) => (
            <li key={v}>
              <span>{v}</span>
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
                <svg viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2 2l8 8M10 2l-8 8" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {values.length < max ? (
        <div className="pt-tag-add">
          <input
            id={id}
            value={draft}
            maxLength={80}
            placeholder={placeholder}
            aria-describedby={hint ? `${id}-hint` : undefined}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
            onKeyDown={onKeyDown}
            onBlur={() => add(draft)}
          />
          <button type="button" className="pt-btn-sm" onClick={() => add(draft)}>
            Add
          </button>
        </div>
      ) : null}
      {left.length && values.length < max ? (
        <div className="pt-suggest" aria-label={`Common choices for ${label.toLowerCase()}`} role="group">
          {left.map((s) => (
            <button key={s} type="button" onClick={() => add(s)}>
              {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
