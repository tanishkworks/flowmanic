import { gunzipSync, gzipSync } from 'node:zlib';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readAll, rows } from '@/lib/admin/orders';

export const BACKUP_BUCKET = 'backups';
export const KEEP_DAYS = 14;

/**
 * Every table with customer or shop data, and the column that names a row. Parents come before the rows that point at them.
 * Left out: gmail_connections (secret tokens). Passwords live in Supabase's own tables, which the server cannot read.
 */
const TABLES = [
  ['plans', 'slug'],
  ['coupons', 'code'],
  ['profiles', 'id'],
  ['orders', 'id'],
  ['service_fulfillments', 'id'],
  ['job_applications_log', 'id'],
  ['campaigns', 'id'],
  ['jobs', 'id'],
  ['job_matches', 'id'],
  ['replies', 'id'],
  ['do_not_email', 'email'],
] as const;

export interface Backup {
  made: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export const pack = (b: Backup): Buffer => gzipSync(JSON.stringify(b));
export function unpack(file: Uint8Array): Backup {
  const b = JSON.parse(gunzipSync(file).toString('utf8')) as Backup;
  if (!b?.made || TABLES.some(([t]) => !Array.isArray(b.tables?.[t]))) throw new Error('this file is not a complete backup');
  return b;
}
const countRows = (b: Backup) => Object.values(b.tables).reduce((n, t) => n + t.length, 0);

async function readTables(admin: SupabaseClient, now: Date): Promise<Backup> {
  const all = await Promise.all(TABLES.map(([t, key]) => readAll<Record<string, unknown>>((a, b) => admin.from(t).select('*').order(key).range(a, b))));
  return { made: now.toISOString(), tables: Object.fromEntries(TABLES.map(([t], i) => [t, all[i]])) };
}

/** Saves one file a day in a private folder, reads it back to be sure, and only then deletes files older than two weeks. */
export async function makeBackup(admin: SupabaseClient, now = new Date()): Promise<{ file: string; rows: number; deleted: number }> {
  const { data: bucket } = await admin.storage.getBucket(BACKUP_BUCKET);
  if (!bucket) {
    const { error } = await admin.storage.createBucket(BACKUP_BUCKET, { public: false });
    if (error) throw new Error(`the backup folder was not made: ${error.message}`);
  } else if (bucket.public) throw new Error('the backup folder is open to everyone, so nothing was saved');

  const folder = admin.storage.from(BACKUP_BUCKET);
  const made = await readTables(admin, now);
  const file = `${now.toISOString().slice(0, 10)}.json.gz`;
  const { error } = await folder.upload(file, pack(made), { contentType: 'application/gzip', upsert: true });
  if (error) throw new Error(`the backup was not saved: ${error.message}`);

  const { data: saved, error: unread } = await folder.download(file);
  if (unread || !saved) throw new Error(`the backup was not read back: ${unread?.message ?? 'no file'}`);
  const total = countRows(made);
  if (countRows(unpack(new Uint8Array(await saved.arrayBuffer()))) !== total) throw new Error('the saved backup is not the same as the database');

  const oldest = `${new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)}.json.gz`;
  const { data: files, error: unlisted } = await folder.list('', { limit: 1000 });
  if (unlisted) throw new Error(`old backups were not listed: ${unlisted.message}`);
  const old = (files ?? []).map((f) => f.name).filter((n) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(n) && n < oldest);
  if (old.length) {
    const { error: kept } = await folder.remove(old);
    if (kept) throw new Error(`old backups were not deleted: ${kept.message}`);
  }
  return { file, rows: total, deleted: old.length };
}

/**
 * Puts missing rows back. Rows that still exist stay as they are, so newer changes are never lost.
 * An account must exist before its rows can return.
 */
export async function restoreMissing(admin: SupabaseClient, b: Backup): Promise<Record<string, number>> {
  const back: Record<string, number> = {};
  for (const [t, key] of TABLES) {
    back[t] = 0;
    for (let i = 0; i < b.tables[t].length; i += 500) {
      const part = b.tables[t].slice(i, i + 500);
      back[t] += (await rows(admin.from(t).upsert(part, { onConflict: key, ignoreDuplicates: true }).select(key))).length;
    }
  }
  return back;
}
