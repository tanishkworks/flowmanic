/** Reply addresses: r-<reply_token>@INBOUND_REPLY_DOMAIN. One address per application. */

const TOKEN = /^[a-z0-9]{16,64}$/;

/** The domain that receives replies, or null when it is not set or not a real domain name. */
export function replyDomain(): string | null {
  const domain = (process.env.INBOUND_REPLY_DOMAIN || '').trim().toLowerCase();
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ? domain : null;
}

/** True when /api/inbound/resend can read what arrives. Until then companies must answer to the customer's own inbox, or their replies are lost. */
export const repliesOpen = (): boolean => Boolean(replyDomain() && process.env.RESEND_API_KEY && process.env.RESEND_WEBHOOK_SECRET);

export function replyAddress(replyToken: string): string | null {
  const domain = replyDomain();
  const token = replyToken.toLowerCase();
  return domain && TOKEN.test(token) ? `r-${token}@${domain}` : null;
}

/** Pull the reply tokens out of a list of recipient headers. Other addresses are ignored. */
export function replyTokens(recipients: string[]): string[] {
  const domain = replyDomain();
  if (!domain) return [];
  const found = new Set<string>();
  for (const value of recipients) {
    for (const [, token, host] of value.toLowerCase().matchAll(/(?<![a-z0-9._%+-])r-([a-z0-9]{16,64})@([a-z0-9.-]+[a-z0-9])/g)) {
      if (host === domain) found.add(token);
    }
  }
  return [...found];
}
