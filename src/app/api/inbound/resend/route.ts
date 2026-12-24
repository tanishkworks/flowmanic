import { Resend } from 'resend';
import { recordOutcome } from '@/lib/apply/record';
import { replyDomain } from '@/lib/replies/address';
import { handleReceived, type ReceivedEvent } from '@/lib/replies/inbound';
import { verifyResendWebhook } from '@/lib/replies/verify';
import { createAdminSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status });

/** Resend calls this for every email that arrives on the reply domain. An error answer makes it try again later. */
export async function POST(req: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const db = createAdminSupabase();
  if (!apiKey || !secret || !db || !replyDomain()) return json({ error: 'Receiving replies is not set up on this server.' }, 503);
  if (Number(req.headers.get('content-length') || 0) > 1_000_000) return json({ error: 'Too large.' }, 413);

  const resend = new Resend(apiKey);
  const event = verifyResendWebhook(resend, await req.text(), req.headers, secret);
  if (!event) return json({ error: 'Invalid webhook signature.' }, 401);

  try {
    return json({ ok: true, ...(await handleReceived(event as ReceivedEvent, { db, resend, recordOutcome })) });
  } catch (err) {
    console.error('[replies] will be retried:', err instanceof Error ? err.message : 'unknown error');
    return json({ error: 'Could not finish. Please send it again.' }, 500);
  }
}
