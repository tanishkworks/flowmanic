import type { Resend } from 'resend';

/**
 * Checks the signature on the raw body and refuses anything older than five minutes.
 * The resend package does both. Returns the event, or null when it cannot be trusted.
 */
export function verifyResendWebhook(resend: Pick<Resend, 'webhooks'>, payload: string, headers: Headers, webhookSecret: string): unknown {
  try {
    return (
      resend.webhooks.verify({
        payload,
        headers: {
          id: headers.get('svix-id') ?? '',
          timestamp: headers.get('svix-timestamp') ?? '',
          signature: headers.get('svix-signature') ?? '',
        },
        webhookSecret,
      }) ?? null
    );
  } catch {
    return null;
  }
}
