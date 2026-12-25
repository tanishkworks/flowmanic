/**
 * Puts back rows that were deleted from the database. Rows that still exist are not changed.
 * Download the file from the "backups" folder in Supabase Storage, then:
 *   npx tsx --env-file=.env.local scripts/restore-backup.ts 2026-12-25.json.gz          shows what is in the file
 *   npx tsx --env-file=.env.local scripts/restore-backup.ts 2026-12-25.json.gz --write  puts it back
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { restoreMissing, unpack } from '../src/lib/admin/backup';
import { supabaseSecretKey, supabaseUrl } from '../src/lib/supabase/env';

async function main() {
  const [file, write] = process.argv.slice(2);
  if (!file) throw new Error('Name the backup file.');
  const backup = unpack(readFileSync(file));
  console.log(`Backup of ${backup.made}`);
  console.table(Object.fromEntries(Object.entries(backup.tables).map(([t, r]) => [t, r.length])));
  if (write !== '--write') return console.log('Nothing was changed. Add --write to put missing rows back.');
  const admin = createClient(supabaseUrl, supabaseSecretKey(), { auth: { persistSession: false } });
  console.table(await restoreMissing(admin, backup));
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
