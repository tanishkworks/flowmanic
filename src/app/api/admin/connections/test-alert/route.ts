import { sendTestAlert } from '@/lib/admin/connections';
import { ownerRoute, OwnerError } from '@/lib/admin/owner';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/** Sends one message to the team's own alert channels. The addresses come from the settings, never from the request. */
export const POST = ownerRoute(async () => {
  const limit = await rateLimit('admin-test-alert', 3, 600);
  if (!limit.ok) throw new OwnerError(`You can send 3 test alerts in 10 minutes. Try again in ${Math.ceil(limit.resetSeconds / 60)} min.`, 429);
  const results = await sendTestAlert(process.env);
  if (!results.length) throw new OwnerError('No alert channel is set up yet. Add the settings for email, Telegram, Slack or Discord first.');
  return { results };
});
