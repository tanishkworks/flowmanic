import type { SupabaseClient } from '@supabase/supabase-js';
import type { GmailStatus } from '@/lib/apply/types';
import { createAdminSupabase } from '@/lib/supabase/server';
import { open, seal, tokenKey } from './crypto';
import { refreshAccessToken, revokeAtGoogle, type AccessResult, type Fetch } from './oauth';
import { logError } from '@/lib/log';

export interface GmailConnection {
  user_id: string;
  gmail_address: string;
  refresh_token_enc: string | null;
  status: 'active' | 'revoked' | 'error';
}

const NOT_CONNECTED: GmailStatus = { connected: false, address: null, needsReconnect: false };
const COLUMNS = 'user_id, gmail_address, refresh_token_enc, status';

export function isGmailConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && tokenKey());
}

export async function getGmailStatus(userId: string): Promise<GmailStatus> {
  const db = createAdminSupabase();
  if (!db) return NOT_CONNECTED;
  const { data, error } = await db.from('gmail_connections').select(COLUMNS).eq('user_id', userId).maybeSingle();
  if (error) logError('gmail', 'status not read', error);
  if (!data) return NOT_CONNECTED;
  const connected = data.status === 'active' && Boolean(data.refresh_token_enc);
  return { connected, address: data.gmail_address, needsReconnect: !connected };
}

export async function saveConnection(
  db: SupabaseClient,
  userId: string,
  grant: { refreshToken: string; address: string; scope: string },
  doFetch: Fetch = fetch,
): Promise<void> {
  const { data: old } = await db.from('gmail_connections').select(COLUMNS).eq('user_id', userId).maybeSingle();
  const { error } = await db.from('gmail_connections').upsert(
    {
      user_id: userId,
      gmail_address: grant.address,
      refresh_token_enc: seal(grant.refreshToken, userId),
      scope: grant.scope,
      status: 'active',
      last_error: null,
      connected_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(`Gmail connection not saved: ${error.message}`);

  // Only for a different address: cancelling an old token of the same account would cancel the new one too
  if (old?.refresh_token_enc && old.gmail_address !== grant.address) {
    const token = open(old.refresh_token_enc, userId);
    if (token) await revokeAtGoogle(token, doFetch);
  }
}

/** Wipes the token here first, then cancels it at Google. Sending stops at once either way. */
export async function disconnectGmail(db: SupabaseClient, userId: string, doFetch: Fetch = fetch): Promise<{ revoked: boolean }> {
  const { data, error } = await db.from('gmail_connections').delete().eq('user_id', userId).select(COLUMNS).maybeSingle();
  if (error) throw new Error(`Gmail connection not removed: ${error.message}`);
  const token = data?.refresh_token_enc ? open(data.refresh_token_enc, userId) : null;
  return { revoked: token ? await revokeAtGoogle(token, doFetch) : false };
}

/** Marks a connection as unusable, unless the customer has connected again in the meantime. */
export async function closeConnection(db: SupabaseClient, conn: GmailConnection, status: 'revoked' | 'error', reason: string): Promise<void> {
  const { error } = await db
    .from('gmail_connections')
    .update({ status, last_error: reason, ...(status === 'revoked' ? { refresh_token_enc: null } : {}) })
    .eq('user_id', conn.user_id)
    .eq('refresh_token_enc', conn.refresh_token_enc ?? '');
  if (error) logError('gmail', 'connection not updated', error);
}

/** A short-lived key for sending. A permission that Google says is gone is marked 'revoked'. */
export async function accessTokenFor(db: SupabaseClient, conn: GmailConnection, doFetch: Fetch = fetch): Promise<AccessResult> {
  const token = conn.refresh_token_enc ? open(conn.refresh_token_enc, conn.user_id) : null;
  // Unreadable means GMAIL_TOKEN_KEY changed. That is our setting to fix, so the connection is left alone.
  if (!token) return { ok: false, reason: 'setup', detail: 'saved Gmail permission cannot be read with GMAIL_TOKEN_KEY' };
  const result = await refreshAccessToken(token, doFetch);
  if (!result.ok && result.reason === 'revoked') {
    await closeConnection(db, conn, 'revoked', 'Google says the Gmail permission has ended.');
  }
  return result;
}
