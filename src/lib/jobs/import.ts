import { createHash } from 'node:crypto';
import { companyKey } from '../apply/types';
import { isUsableApplyAddress } from './email';
import type { Db } from './ingest';
import { must } from './ingest';
import { MAX_MIN_YEARS, type JobRow } from './sources';
import { clip, htmlToText, safeUrl, tidy } from './text';
import { parseYears } from './years';

export interface ImportResult {
  added: number;
  skipped: { line: number; reason: string }[];
}
export const MAX_CSV_CHARS = 2_000_000;
export const MAX_CSV_ROWS = 2000;
const COLUMNS = ['title', 'company', 'location', 'email', 'url', 'source_note', 'description'] as const;

/** Reads CSV with quoted fields, and remembers the line each row starts on. */
export function parseCsv(csv: string): { line: number; cells: string[] }[] {
  const s = csv.replace(/^\ufeff/, '');
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) rows.push({ line: startLine, cells: cells.map((c) => c.trim()) });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\n') line++;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') cell += s[++i];
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n' || (ch === '\r' && s[i + 1] !== '\n')) {
      endRow();
      startLine = line;
    } else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
}

/** Checks every row. An application email is only accepted together with where it was published. */
export function readImport(csv: string): { rows: { line: number; row: JobRow }[]; skipped: ImportResult['skipped']; error?: string } {
  if (csv.length > MAX_CSV_CHARS) return { rows: [], skipped: [], error: 'This file is too large. Please split it into smaller files.' };
  const all = parseCsv(csv);
  const head = all.shift();
  const names = head?.cells.map((h) => h.toLowerCase().replace(/\s+/g, '_')) ?? [];
  const missing = ['title', 'company'].filter((c) => !names.includes(c));
  if (missing.length) return { rows: [], skipped: [], error: `The first line must name the columns: ${COLUMNS.join(', ')}. Missing: ${missing.join(', ')}.` };
  if (all.length > MAX_CSV_ROWS) return { rows: [], skipped: [], error: `Please import at most ${MAX_CSV_ROWS} jobs at a time.` };

  const rows: { line: number; row: JobRow }[] = [];
  const skipped: ImportResult['skipped'] = [];
  const seen = new Set<string>();
  for (const { line, cells } of all) {
    const get = (c: (typeof COLUMNS)[number]) => cells[names.indexOf(c)] ?? '';
    const skip = (reason: string) => void skipped.push({ line, reason });
    const title = clip(tidy(htmlToText(get('title'))).replace(/\n/g, ' '), 200);
    const company = clip(tidy(htmlToText(get('company'))).replace(/\n/g, ' '), 120);
    const email = get('email').toLowerCase();
    const url = safeUrl(get('url'));
    const note = clip(tidy(get('source_note')).replace(/\n/g, ' '), 400);
    if (!title || !companyKey(company)) { skip('Title and company are required.'); continue; }
    if (!email && !get('url')) { skip('An application email or a link is required.'); continue; }
    if (get('url') && !url) { skip('The link must start with https://.'); continue; }
    if (email && !/^[a-z0-9][a-z0-9._%+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,24}$/.test(email)) { skip('The email address is not valid.'); continue; }
    if (email && !isUsableApplyAddress(email)) { skip('This address does not look like one that takes applications.'); continue; }
    if (email && note.length < 5) { skip('An email needs a source_note that says where the company published it.'); continue; }
    const location = clip(tidy(get('location')).replace(/\n/g, ' '), 300);
    const text = htmlToText(get('description'));
    const years = parseYears(title, text);
    if (years.min !== null && years.min > MAX_MIN_YEARS) { skip('This job asks for too much experience.'); continue; }
    const id = createHash('sha256').update([companyKey(company), title.toLowerCase(), location.toLowerCase(), email, url ?? ''].join('|')).digest('hex').slice(0, 32);
    if (seen.has(id)) { skip('This job is in the file twice.'); continue; }
    seen.add(id);
    rows.push({ line, row: { source: 'admin', source_id: id, title, company, company_key: companyKey(company), location: location || 'India', remote: /\bremote\b|work from home/i.test(`${location} ${title}`), min_years: years.min, max_years: years.max, description: clip(text, 8000) || title, apply_url: url, apply_email: email || null, email_evidence: email ? `Added by admin. Source: ${note}` : null, posted_at: null } });
  }
  return { rows, skipped };
}

export async function importJobs(db: Db, csv: string): Promise<ImportResult & { error?: string }> {
  const { rows, skipped, error } = readImport(csv);
  if (error) return { added: 0, skipped, error };
  let added = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const known = new Set((must(await db.from('jobs').select('source_id').eq('source', 'admin').in('source_id', batch.map((b) => b.row.source_id)), 'read imports') ?? []).map((r) => r.source_id as string));
    must(await db.from('jobs').upsert(batch.map((b) => ({ ...b.row, closed: false, last_seen_at: new Date().toISOString() })), { onConflict: 'source,source_id' }), 'save imports');
    for (const b of batch) {
      if (known.has(b.row.source_id)) skipped.push({ line: b.line, reason: 'This job was imported before. It stays open for another 30 days.' });
      else added++;
    }
  }
  return { added, skipped: skipped.sort((a, b) => a.line - b.line) };
}
