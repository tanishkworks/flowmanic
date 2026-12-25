import { Resend } from 'resend';
import { within } from '@/lib/timeout';
import { logError, logWarn } from '@/lib/log';

async function post(url: string, payload: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
}

/**
 * Tells the Flowmanic team that something needs them (new audit, payment to check).
 * Sends plain text to every channel configured in the environment. Never throws. True when at least one arrived.
 */
export async function alertTeam(subject: string, lines: string[]): Promise<boolean> {
  const text = [subject, '', ...lines].join('\n');
  const jobs: Promise<void>[] = [];

  if (process.env.RESEND_API_KEY) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    jobs.push(
      within(
        10_000,
        'Resend',
        resend.emails.send({
          from: process.env.RESEND_FROM || 'Flowmanic <hello@flowmanic.tech>',
          to: [process.env.ORDER_ALERT_EMAIL || process.env.NOTIFICATION_EMAIL || 'hello@flowmanic.tech'],
          subject,
          text,
        }),
      ).then((res) => {
        if (res.error) throw new Error(res.error.message);
      }),
    );
  }
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    jobs.push(
      post(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        chat_id: process.env.TELEGRAM_CHAT_ID,
        text,
      }),
    );
  }
  if (process.env.SLACK_WEBHOOK_URL) jobs.push(post(process.env.SLACK_WEBHOOK_URL, { text }));
  if (process.env.DISCORD_WEBHOOK_URL) {
    jobs.push(post(process.env.DISCORD_WEBHOOK_URL, { content: text.slice(0, 1900), allowed_mentions: { parse: [] } }));
  }

  if (jobs.length === 0) {
    logWarn('alerts', `No alert channel configured, so nobody was told: ${subject}`);
    return false;
  }
  let sent = false;
  for (const r of await Promise.allSettled(jobs)) {
    if (r.status === 'rejected') logError('alerts', 'failed', r.reason);
    else sent = true;
  }
  return sent;
}
