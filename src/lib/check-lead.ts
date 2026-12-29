/**
 * What we keep about a person who signed in to see their resume result: the score, and whether we may contact them.
 * It sits in the server-only part of their account (app_metadata), so they can only change it through our own route
 * and it is deleted with the account. The resume itself is never sent here.
 */
export interface CheckLead {
  score?: number;
  checked_at?: string;
  contact: boolean;
  /** When they last gave or took back permission */
  contact_at?: string;
}
const KEY = 'resume_check';

export function readLead(meta: unknown): CheckLead | null {
  const x = (meta as Record<string, unknown> | null | undefined)?.[KEY] as Partial<CheckLead> | undefined;
  return x && typeof x === 'object' ? { ...x, contact: x.contact === true } : null;
}

/** The new record, or null when the browser sent nothing usable. Permission is only ever a plain true. */
export function nextLead(old: CheckLead | null, body: unknown, now = new Date()): CheckLead | null {
  const { score, contact } = (body && typeof body === 'object' ? body : {}) as { score?: unknown; contact?: unknown };
  const scored = Number.isInteger(score) && (score as number) >= 0 && (score as number) <= 100;
  const answered = typeof contact === 'boolean';
  if ((score !== undefined && !scored) || (contact !== undefined && !answered) || (!scored && !answered)) return null;
  const at = now.toISOString();
  return {
    ...(old ?? { contact: false }),
    ...(scored && { score: score as number, checked_at: at }),
    ...(answered && contact !== old?.contact && { contact, contact_at: at }),
  };
}

export const leadMeta = (lead: CheckLead) => ({ [KEY]: lead });
