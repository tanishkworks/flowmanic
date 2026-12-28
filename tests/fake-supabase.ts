import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, any>;

/** A small in-memory stand-in for the parts of supabase-js that the reply and payment code uses. */
export function fakeSupabase(tables: Record<string, Row[]>, unique: Record<string, string> = {}) {
  const rpcCalls: { name: string; args: unknown }[] = [];
  /** Set to a "table.action" to make that step fail once. */
  const fail = { next: '' };

  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const tests: ((r: Row) => boolean)[] = [];
    let action = 'select';
    let values: Row[] = [];
    let ignoreDuplicates = false;
    let page = [0, Infinity];

    const run = (): { data: Row[] | null; error: { message: string; code?: string } | null } => {
      if (fail.next === `${table}.${action}`) {
        fail.next = '';
        return { data: null, error: { message: 'connection lost' } };
      }
      if (action === 'insert' || action === 'upsert') {
        const key = unique[table];
        const added: Row[] = [];
        for (const v of values) {
          if (key && rows.some((r) => r[key] === v[key])) {
            if (ignoreDuplicates) continue;
            return { data: null, error: { message: 'duplicate key', code: '23505' } };
          }
          const row = { id: randomUUID(), ...v };
          rows.push(row);
          added.push(row);
        }
        return { data: added.map((r) => ({ ...r })), error: null };
      }
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (action === 'update') for (const r of hit) Object.assign(r, values[0]);
      return { data: hit.slice(page[0], page[1] + 1).map((r) => ({ ...r })), error: null };
    };

    const q: any = {
      select: () => q,
      insert: (v: Row | Row[]) => ((action = 'insert'), (values = [v].flat()), q),
      update: (v: Row) => ((action = 'update'), (values = [v]), q),
      upsert: (v: Row | Row[], o: { ignoreDuplicates?: boolean } = {}) => (
        (action = 'upsert'), (values = [v].flat()), (ignoreDuplicates = Boolean(o.ignoreDuplicates)), q
      ),
      eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), q),
      gte: (c: string, v: string) => (tests.push((r) => r[c] >= v), q),
      in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
      not: (c: string, op: string, v: string | null) => (
        tests.push((r) => (op === 'is' ? (r[c] ?? null) !== v : !String(r[c] ?? '').startsWith(String(v).replace(/%$/, '')))), q
      ),
      order: () => q,
      range: (a: number, b: number) => ((page = [a, b]), q),
      is: (c: string, v: null) => (tests.push((r) => (r[c] ?? null) === v), q),
      maybeSingle: async () => {
        const res = run();
        return res.error ? res : { data: res.data?.[0] ?? null, error: null };
      },
      single: async () => {
        const res = run();
        if (res.error) return res;
        return res.data?.length === 1 ? { data: res.data[0], error: null } : { data: null, error: { message: 'not one row' } };
      },
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return q;
  };

  const db = {
    from,
    rpc: async (name: string, args: unknown) => (rpcCalls.push({ name, args }), { data: null, error: null }),
  } as unknown as SupabaseClient;
  return { db, tables, rpcCalls, fail };
}
