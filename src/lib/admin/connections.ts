import { cleanUpiId } from '@/config/brand';
import { allBoards } from '@/lib/jobs/boards';

/**
 * What the Connections page knows about every service Flowmanic uses.
 * Everything returned here goes to the browser. So every text is written in this file: never pass on a setting's
 * value, an address with a key in it, or the words of a service's own answer.
 */
export type Env = Record<string, string | undefined>;
export type Group = 'sell' | 'team' | 'later';
/** set: the settings are there, but nothing proved that they work. unknown: cannot be checked from here. */
export type State = 'working' | 'set' | 'missing' | 'problem' | 'unknown';

export interface Service {
  id: string;
  group: Group;
  name: string;
  /** What it does, and what breaks without it. */
  effect: string;
  state: State;
  detail: string;
  /** Names of the settings to add. Never their values. */
  missing: string[];
  /** True when this stops sales now. It is the only thing the page shows in orange. */
  stops: boolean;
  /** A live check exists for this one. */
  live: boolean;
  link: { label: string; href: string };
}

export interface Switches {
  /** The "Continue with Google" button is shown on the site. */
  googleSignIn: boolean;
}

export const VERCEL = 'https://vercel.com/tanishk20/flowmanic';
export const VERCEL_SETTINGS = `${VERCEL}/settings/environment-variables`;
export const GITHUB = 'https://github.com/tanishkworks/flowmanic';
const SUPABASE = 'https://supabase.com/dashboard/project/jfjwtaudnqnqafpebooa';

const val = (env: Env, name: string) => env[name]?.trim() ?? '';
const lacking = (env: Env, names: string[]) => names.filter((n) => !val(env, n));
const supabaseKeys = (env: Env) => ({
  url: val(env, 'NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, ''),
  open: val(env, 'NEXT_PUBLIC_SUPABASE_ANON_KEY') || val(env, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  secret: val(env, 'SUPABASE_SERVICE_ROLE_KEY') || val(env, 'SUPABASE_SECRET_KEY'),
});
const isHttps = (url: string) => URL.canParse(url) && new URL(url).protocol === 'https:';

const RAZORPAY_SETTINGS = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'];
const razorpayReady = (env: Env) => !lacking(env, RAZORPAY_SETTINGS).length && val(env, 'RAZORPAY_KEY_ID').startsWith('rzp_live_');

/** How customers pay with these settings. Follows getActivePaymentMode and isPaymentConfigured in src/lib/payments/adapter.ts. */
export function payingBy(env: Env): 'razorpay' | 'upi' | 'other' | 'nothing' {
  const upi = Boolean(cleanUpiId(env.UPI_ID || env.NEXT_PUBLIC_UPI_ID || ''));
  const provider = val(env, 'PAYMENT_PROVIDER').toLowerCase();
  if (provider === 'razorpay') return razorpayReady(env) ? 'razorpay' : upi ? 'upi' : 'nothing';
  const confirms = Boolean(env.PAYMENT_WEBHOOK_SECRET);
  if (provider === 'hosted_link' && env.NEXT_PUBLIC_CHECKOUT_URL_REMAKE) return confirms ? 'other' : 'nothing';
  if (provider === 'gateway_api' && env.PAYMENT_GATEWAY_BASE_URL && env.PAYMENT_GATEWAY_API_KEY) return confirms ? 'other' : 'nothing';
  return upi ? 'upi' : 'nothing';
}

/** Everything the settings alone can tell. The page shows this at once, before the live checks are in. */
export function fromSettings(env: Env, { googleSignIn }: Switches): Service[] {
  const paying = payingBy(env);
  // Flowmanic sells by UPI. Razorpay gets a row only if someone adds one of its keys.
  const usesRazorpay = lacking(env, RAZORPAY_SETTINGS).length < RAZORPAY_SETTINGS.length;
  const wantsRazorpay = usesRazorpay && val(env, 'PAYMENT_PROVIDER').toLowerCase() === 'razorpay';

  /** The usual case: a list of settings that must all be there. */
  const service = (s: Omit<Service, 'state' | 'missing' | 'stops' | 'live'> & { needs?: string[] } & Partial<Service>): Service => {
    const { needs = [], ...rest } = s;
    const missing = rest.missing ?? lacking(env, needs);
    const some = missing.length > 0 && missing.length < needs.length;
    return {
      stops: false,
      live: false,
      ...rest,
      missing,
      state: rest.state ?? (missing.length ? 'missing' : 'set'),
      detail: missing.length && !rest.state ? (some ? 'Some of its settings are in, but not all.' : '') : rest.detail,
    };
  };

  const db = supabaseKeys(env);
  const dbMissing = [
    ...(db.url ? [] : ['NEXT_PUBLIC_SUPABASE_URL']),
    ...(db.open ? [] : ['NEXT_PUBLIC_SUPABASE_ANON_KEY']),
    ...(db.secret ? [] : ['SUPABASE_SERVICE_ROLE_KEY']),
  ];
  const upiTyped = Boolean(val(env, 'UPI_ID') || val(env, 'NEXT_PUBLIC_UPI_ID'));
  const upiGood = Boolean(cleanUpiId(env.UPI_ID || env.NEXT_PUBLIC_UPI_ID || ''));
  const razorpayMissing = lacking(env, RAZORPAY_SETTINGS);
  const wrongRazorpayKey = !razorpayMissing.length && !razorpayReady(env);
  const webhook = (name: string): Partial<Service> =>
    val(env, name) && !isHttps(val(env, name)) ? { state: 'problem', detail: `${name} is not a web address that starts with https. Copy it again.` } : {};
  const read = allBoards(env as NodeJS.ProcessEnv);
  const badBoards = read.bad.length;

  return [
    service({
      id: 'vercel', group: 'sell', name: 'Website and hosting (Vercel)', live: true,
      effect: 'Runs the site. Without it, nobody can open Flowmanic.',
      state: 'set', detail: 'You are looking at a page that this site sent you.',
      link: { label: 'Open Vercel', href: VERCEL },
    }),
    service({
      id: 'supabase', group: 'sell', name: 'Database and files (Supabase)', live: !dbMissing.length, missing: dbMissing, stops: dbMissing.length > 0,
      effect: 'Keeps accounts, orders and resumes. Without it, nobody can sign in or order.',
      detail: 'The address and keys are in.',
      link: { label: 'Open Supabase', href: SUPABASE },
    }),
    service({
      id: 'resend', group: 'sell', name: 'Customer emails (Resend)', needs: ['RESEND_API_KEY'], live: Boolean(val(env, 'RESEND_API_KEY')),
      effect: 'Emails customers when their payment is confirmed and when their resume is ready. Without it, you have to tell them yourself.',
      detail: 'The key is in.',
      link: { label: 'Open Resend', href: val(env, 'RESEND_API_KEY') ? 'https://resend.com/domains' : 'https://resend.com/api-keys' },
    }),
    service({
      id: 'upi', group: 'sell', name: 'Payments by UPI', missing: upiTyped ? [] : ['UPI_ID'],
      effect: 'Customers pay to your UPI ID and you approve each payment in Orders.',
      state: upiGood ? 'unknown' : upiTyped ? 'problem' : 'missing',
      detail: upiGood
        ? paying === 'upi'
          ? 'Your UPI ID is in, and customers pay this way now. Only a real payment proves that the money arrives.'
          : paying === 'nothing'
            ? 'Checkout is closed: PAYMENT_PROVIDER sends customers to another payment page, but PAYMENT_WEBHOOK_SECRET is missing, so those payments could never be confirmed. Add it, or set PAYMENT_PROVIDER to upi_verified.'
            : 'Your UPI ID is in, but customers pay another way now.'
        : upiTyped
          ? 'UPI_ID does not look like a UPI ID, so the site ignores it. It should look like name@bank.'
          : paying === 'nothing' ? 'No way to pay is set up, so nobody can buy.' : 'Not needed while customers pay another way.',
      stops: paying === 'nothing' && !wantsRazorpay,
      link: upiGood ? { label: 'See your orders', href: '/admin/orders' } : { label: 'Open Vercel settings', href: VERCEL_SETTINGS },
    }),
    ...(usesRazorpay ? [
    service({
      id: 'razorpay', group: 'sell', name: 'Payments by Razorpay', needs: RAZORPAY_SETTINGS,
      live: razorpayReady(env),
      effect: 'Takes UPI, cards and net banking, and confirms each payment by itself.',
      ...(wrongRazorpayKey
        ? { state: 'problem' as const, detail: 'RAZORPAY_KEY_ID is not a live key, so the site does not use it. A live key starts with rzp_live_.' }
        : razorpayMissing.length && paying === 'nothing'
          ? { state: 'missing' as const, detail: 'No way to pay is set up, so nobody can buy.' }
          : razorpayMissing.length && paying === 'upi'
            ? { state: 'missing' as const, detail: 'Customers pay by UPI until this is set up.' }
            : { detail: 'The keys are in.' }),
      stops: paying === 'nothing' && wantsRazorpay,
      link: { label: 'Open Razorpay', href: 'https://dashboard.razorpay.com/' },
    }),
    ] : []),
    service({
      id: 'google', group: 'sell', name: 'Sign-in with Google', live: Boolean(db.url && db.open),
      effect: 'Lets customers sign in without a password. Without it, they use email and a password.',
      state: 'set', detail: googleSignIn ? 'The Google button is shown on the site.' : 'The Google button is still hidden on the site.',
      link: { label: 'Open sign-in settings', href: `${SUPABASE}/auth/providers` },
    }),

    service({
      id: 'alert_email', group: 'team', name: 'Alerts by email', needs: ['RESEND_API_KEY'], live: Boolean(val(env, 'RESEND_API_KEY')),
      effect: 'Emails you when an order or a problem needs you.',
      detail: 'Uses the same Resend key as customer emails.',
      link: { label: 'Open Resend', href: 'https://resend.com/emails' },
    }),
    service({
      id: 'telegram', group: 'team', name: 'Alerts on Telegram', needs: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
      live: !lacking(env, ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']).length,
      effect: 'Sends you the same alerts as a Telegram message.',
      detail: 'The bot and the chat are in.',
      link: { label: 'Open BotFather', href: 'https://t.me/BotFather' },
    }),
    service({
      id: 'slack', group: 'team', name: 'Alerts on Slack', needs: ['SLACK_WEBHOOK_URL'],
      effect: 'Posts the same alerts in a Slack channel.',
      detail: 'A check would post a message, so only a test alert can prove that this works.',
      ...webhook('SLACK_WEBHOOK_URL'),
      link: { label: 'Open Slack apps', href: 'https://api.slack.com/apps' },
    }),
    service({
      id: 'discord', group: 'team', name: 'Alerts on Discord', needs: ['DISCORD_WEBHOOK_URL'],
      effect: 'Posts the same alerts in a Discord channel.',
      detail: 'A check would post a message, so only a test alert can prove that this works.',
      ...webhook('DISCORD_WEBHOOK_URL'),
      link: { label: 'Open Discord', href: 'https://discord.com/channels/@me' },
    }),
    service({
      id: 'mailbox', group: 'team', name: 'The hello@ mailbox (Zoho Mail)', state: 'unknown',
      effect: 'Receives what customers write to you. Without it, their questions and refund requests are lost.',
      detail: 'Send it an email from another account and see if it arrives.',
      link: { label: 'Open Zoho Mail', href: 'https://www.zoho.com/mail/login.html' },
    }),

    service({
      id: 'gmail', group: 'later', name: 'Customer Gmail', needs: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GMAIL_TOKEN_KEY'],
      effect: 'Sends applications from the customer’s own Gmail. Without it, customers only get links to jobs.',
      detail: 'Only a customer who allows Gmail can prove that this works.',
      link: { label: 'Open Google Cloud', href: 'https://console.cloud.google.com/apis/credentials' },
    }),
    service({
      id: 'ai', group: 'later', name: 'AI (Anthropic)', needs: ['ANTHROPIC_API_KEY'], live: Boolean(val(env, 'ANTHROPIC_API_KEY')),
      effect: 'Matches jobs and writes the emails. Without it, no jobs are matched.',
      detail: 'The key is in.',
      link: { label: 'Open Anthropic', href: 'https://platform.claude.com/settings/keys' },
    }),
    service({
      id: 'cron', group: 'later', name: 'Automatic runs', live: !dbMissing.length && Boolean(val(env, 'VERCEL')),
      effect: 'Starts the job search and the sending on a timer. Without it, nothing runs by itself.',
      state: val(env, 'VERCEL') ? 'set' : 'unknown',
      detail: val(env, 'VERCEL') ? 'Vercel starts the job search every hour.' : 'This copy of the site does not run on Vercel, so nothing starts by itself.',
      link: { label: 'Open the timer', href: `${VERCEL}/observability/schedules` },
    }),
    service({
      id: 'sources', group: 'later', name: 'Job sources',
      effect: 'The company job boards we read to find open jobs.',
      ...(badBoards
        ? { state: 'problem' as const, detail: `${badBoards} ${badBoards === 1 ? 'entry' : 'entries'} in JOB_BOARDS cannot be read. Write each one like greenhouse:acme.` }
        : { detail: `${read.boards.length} job boards are on the list. Nothing has to be added, but you can add more in JOB_BOARDS.` }),
      link: { label: 'See matched jobs', href: '/admin/jobs' },
    }),
    service({
      id: 'replies', group: 'later', name: 'Replies from companies', needs: ['INBOUND_REPLY_DOMAIN', 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET'],
      effect: 'Shows company replies in the customer’s dashboard. Without it, replies only reach the customer’s own inbox.',
      detail: 'Only a real reply can prove that this works.',
      link: { label: 'Open webhooks', href: 'https://resend.com/webhooks' },
    }),
  ];
}

/* ---------- live checks: they only read, and never post or change anything ---------- */

type Found = Pick<Service, 'state' | 'detail'> & { stops?: boolean };
interface Answer {
  /** 0: no answer in time. */
  status: number;
  body: any;
}
interface Io {
  env: Env;
  fetchFn: typeof fetch;
  timeoutMs: number;
}

/** Never throws, and never lets a key travel on to another address. */
async function ask({ fetchFn, timeoutMs }: Io, url: string, headers: Record<string, string> = {}, post?: unknown): Promise<Answer> {
  // A key with a space or a line break in it cannot be sent at all
  if (Object.values(headers).some((h) => /[^\x20-\x7e]/.test(h))) return { status: 401, body: null };
  try {
    const res = await fetchFn(url, {
      method: post ? 'POST' : 'GET',
      // Resend refuses requests that do not name their sender
      headers: { 'User-Agent': 'connection-check', ...(post ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: post ? JSON.stringify(post) : undefined,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  }
}

const isOk = (a: Answer) => a.status >= 200 && a.status < 300;
const refused = (a: Answer) => a.status === 401 || a.status === 403;
/** The service is slow, busy or down. That says nothing about our settings. */
const noAnswer = (who: string, a: Answer): Found => ({
  state: 'unknown',
  detail: a.status === 0 ? `${who} did not answer in time. Check again in a minute.` : `${who} answered with an error (${a.status}). Check again in a minute.`,
});

function checkVercel({ env }: Io): Found {
  const sha = /^[0-9a-f]{7,40}$/i.test(val(env, 'VERCEL_GIT_COMMIT_SHA')) ? val(env, 'VERCEL_GIT_COMMIT_SHA').slice(0, 7) : '';
  const where = val(env, 'VERCEL_ENV');
  if (!where) return { state: 'unknown', detail: 'This copy of the site does not run on Vercel, so its version is not known.' };
  const version = sha ? ` Version ${sha}.` : '';
  return where === 'production'
    ? { state: 'working', detail: `The live site sent you this page.${version}` }
    : { state: 'working', detail: `This is a test copy, not the live site.${version}` };
}

async function checkSupabase(io: Io): Promise<Found> {
  const { url, secret } = supabaseKeys(io.env);
  const headers = { apikey: secret, Authorization: `Bearer ${secret}` };
  const [rows, bucket] = await Promise.all([
    ask(io, `${url}/rest/v1/plans?select=slug&limit=1`, headers),
    ask(io, `${url}/storage/v1/bucket/resumes`, headers),
  ]);
  const bad = (detail: string): Found => ({ state: 'problem', detail, stops: true });
  if (refused(rows)) return bad('Supabase refuses the secret key. Copy it again from the project’s API keys.');
  if (rows.status === 404) return bad('Supabase answers, but the tables are missing. Run the files in supabase/migrations.');
  if (!isOk(rows)) return bad('The database did not answer. Open Supabase and see if the project is paused.');
  // Supabase answers 400 for a bucket that does not exist
  if (bucket.status === 400 || bucket.status === 404) return bad('The database works, but the private folder "resumes" is missing, so nobody can upload a resume.');
  if (!isOk(bucket)) return bad('The database works, but the file storage did not answer, so resumes may not upload or open.');
  if (bucket.body?.public !== false) return bad('The folder "resumes" is not private. Make it private now, because strangers could open customers’ resumes.');
  return { state: 'working', detail: 'The database answered, and the folder for resumes is there and private.' };
}

async function checkResend(io: Io): Promise<Found> {
  const a = await ask(io, 'https://api.resend.com/domains', { Authorization: `Bearer ${val(io.env, 'RESEND_API_KEY')}` });
  if (a.status === 401 && a.body?.name === 'restricted_api_key') {
    return { state: 'set', detail: 'Resend knows the key. It is a key that may only send, so it cannot tell us if your domain is ready. A test alert proves that sending works.' };
  }
  if (a.status === 400 || refused(a)) return { state: 'problem', detail: 'Resend refuses the key, so no emails go out. Make a new key in Resend.' };
  if (!isOk(a) || !Array.isArray(a.body?.data)) return noAnswer('Resend', a);
  const from = val(io.env, 'RESEND_FROM') || 'hello@flowmanic.tech';
  const domain = /@([^\s@>]+)>?$/.exec(from)?.[1].toLowerCase();
  if (!domain) return { state: 'problem', detail: 'RESEND_FROM is not an email address, so no emails go out.' };
  const found = (a.body.data as { name?: string; status?: string }[]).find((d) => d.name?.toLowerCase() === domain);
  if (!found && a.body.has_more) return { state: 'set', detail: 'The key works. Your account has many domains, so look in Resend for the one in RESEND_FROM.' };
  if (!found) return { state: 'problem', detail: 'The key works, but the domain in RESEND_FROM is not in your Resend account, so emails are refused.' };
  if (found.status === 'partially_verified') return { state: 'set', detail: 'The key works, but Resend has verified only a part of your domain. Send a test alert to be sure.' };
  if (found.status !== 'verified') return { state: 'problem', detail: 'The key works, but your sending domain is not verified, so emails are refused. Open Resend to see which DNS records are missing.' };
  return { state: 'working', detail: 'The key works and your sending domain is verified.' };
}

async function checkRazorpay(io: Io): Promise<Found> {
  const paying = payingBy(io.env) === 'razorpay';
  const basic = Buffer.from(`${val(io.env, 'RAZORPAY_KEY_ID')}:${val(io.env, 'RAZORPAY_KEY_SECRET')}`).toString('base64');
  const a = await ask(io, 'https://api.razorpay.com/v1/payments?count=1', { Authorization: `Basic ${basic}` });
  if (refused(a)) return { state: 'problem', stops: paying, detail: `Razorpay refuses the live keys${paying ? ', so nobody can pay' : ''}. Make new keys in Razorpay.` };
  if (!isOk(a)) return noAnswer('Razorpay', a);
  return {
    state: 'working',
    detail: paying
      ? 'The live keys work, and customers pay this way now. Only a real payment proves that the webhook works.'
      : 'The live keys work, but customers do not pay this way yet. Set PAYMENT_PROVIDER to razorpay to switch.',
  };
}

async function checkGoogle(io: Io, { googleSignIn }: Switches): Promise<Found> {
  const { url, open } = supabaseKeys(io.env);
  const a = await ask(io, `${url}/auth/v1/settings`, { apikey: open });
  if (refused(a)) return { state: 'problem', detail: 'Supabase refuses the public key, so customers cannot sign in at all.', stops: true };
  if (!isOk(a)) return noAnswer('Supabase', a);
  const on = a.body?.external?.google === true;
  if (on && googleSignIn) return { state: 'working', detail: 'Google is on in Supabase and the button is shown. Try it once yourself to be sure.' };
  if (on) return { state: 'set', detail: 'Google is on in Supabase, but the button is still hidden on the site. Ask Claude to show it.' };
  if (googleSignIn) return { state: 'problem', detail: 'The button is shown, but Google is off in Supabase, so it fails. Turn Google on in Supabase.' };
  return { state: 'missing', detail: 'Google is off in Supabase, and the button is hidden.' };
}

const telegramUrl = (env: Env, method: string) =>
  `https://api.telegram.org/bot${encodeURIComponent(val(env, 'TELEGRAM_BOT_TOKEN')).replace('%3A', ':')}/${method}`;
/** The bot's public name, such as "@my_bot", or '' when Telegram did not say. */
const botName = (a: Answer) => (/^\w{3,40}$/.test(a.body?.result?.username ?? '') ? `@${a.body.result.username}` : '');

async function checkTelegram(io: Io): Promise<Found> {
  const a = await ask(io, telegramUrl(io.env, 'getMe'));
  if (refused(a) || a.status === 404) return { state: 'problem', detail: 'Telegram does not know this bot. Copy TELEGRAM_BOT_TOKEN again from BotFather.' };
  if (!isOk(a) || a.body?.ok !== true) return noAnswer('Telegram', a);
  return { state: 'set', detail: `The bot ${botName(a)} works. Only a test alert proves that it can write to your chat.`.replace('  ', ' ') };
}

/**
 * Why Telegram did not deliver, and which chat number would work. Asked only after a refusal.
 * The number comes from people who wrote to the bot in the last day, never from our own settings.
 */
async function whyTelegramRefused(io: Io, sent: Answer): Promise<string> {
  if (sent.status === 401 || sent.status === 404) return 'Telegram does not know this bot. Copy TELEGRAM_BOT_TOKEN again.';
  const [me, updates] = await Promise.all([ask(io, telegramUrl(io.env, 'getMe')), ask(io, telegramUrl(io.env, 'getUpdates'))]);
  const bot = botName(me) || 'your bot';
  const chats = new Map<string, string>();
  for (const u of Array.isArray(updates.body?.result) ? updates.body.result : []) {
    const chat = u?.message?.chat;
    if (chat?.type !== 'private' || !Number.isSafeInteger(chat.id)) continue;
    chats.set(String(chat.id), String(chat.first_name ?? '').replace(/[^\p{L}\p{M} ]/gu, '').trim().slice(0, 30));
  }
  if (chats.has(val(io.env, 'TELEGRAM_CHAT_ID'))) return `Telegram refused it, but the chat number is right. Open ${bot} in Telegram, unblock it if you blocked it, and try again.`;
  if (chats.size) {
    const found = [...chats].slice(-5).map(([id, name]) => (name ? `${id} (${name})` : id)).join(', ');
    return `The saved chat number is wrong. These people wrote to ${bot} in the last day: ${found}. Save your own number as TELEGRAM_CHAT_ID in Vercel, then deploy again.`;
  }
  if (updates.status === 409) return `Telegram refused it. Another tool, such as n8n, already uses ${bot}, so your chat number cannot be looked up here. Make a new bot only for Flowmanic.`;
  return `Telegram refused it. Open ${bot} in Telegram, press Start, send it "hi", and send this test again. If it is still refused, this page will show your chat number.`;
}

/** The job search marks each job board when it reads it, and reads every board again after 8 hours. */
async function checkRuns(io: Io): Promise<Found> {
  const { url, secret } = supabaseKeys(io.env);
  const a = await ask(io, `${url}/rest/v1/jobs?select=last_seen_at&source=eq._board&order=last_seen_at.desc&limit=1`, { apikey: secret, Authorization: `Bearer ${secret}` });
  if (!isOk(a) || !Array.isArray(a.body)) return noAnswer('The database', a);
  const last = Date.parse(a.body[0]?.last_seen_at ?? '');
  if (!(last > 0)) return { state: 'set', detail: 'Vercel starts the job search every hour, but it has not run yet.' };
  const hours = Math.floor((Date.now() - last) / 3_600_000);
  if (hours >= 12) return { state: 'problem', detail: `The job search last ran ${hours} hours ago. It should run every hour, so look at the timer in Vercel.` };
  return { state: 'working', detail: 'Vercel starts the job search every hour, and it ran in the last 12 hours.' };
}

async function checkAnthropic(io: Io): Promise<Found> {
  const a = await ask(io, 'https://api.anthropic.com/v1/models?limit=1', {
    'x-api-key': val(io.env, 'ANTHROPIC_API_KEY'),
    'anthropic-version': '2026-10-21',
  });
  if (refused(a)) return { state: 'problem', detail: 'Anthropic refuses the key. Make a new one.' };
  if (!isOk(a)) return noAnswer('Anthropic', a);
  return { state: 'working', detail: 'The key works. This check cannot see how much credit is left.' };
}

/** Asks every service at once. A service that fails only changes its own row. */
export async function checkConnections(env: Env, switches: Switches, fetchFn: typeof fetch = fetch, timeoutMs = 5000): Promise<Service[]> {
  const io: Io = { env, fetchFn, timeoutMs };
  const services = fromSettings(env, switches);
  // Customer emails and team alerts use one key, so it is asked about once
  let resend: Promise<Found> | undefined;
  const mail = () => (resend ??= checkResend(io));
  const checks: Record<string, () => Found | Promise<Found>> = {
    vercel: () => checkVercel(io),
    supabase: () => checkSupabase(io),
    resend: mail,
    alert_email: mail,
    razorpay: () => checkRazorpay(io),
    google: () => checkGoogle(io, switches),
    telegram: () => checkTelegram(io),
    ai: () => checkAnthropic(io),
    cron: () => checkRuns(io),
  };
  return Promise.all(
    services.map(async (s) => {
      if (!s.live) return s;
      try {
        return { ...s, ...(await checks[s.id]()) };
      } catch {
        return { ...s, state: 'unknown' as const, detail: 'The check did not work. Check again in a minute.' };
      }
    }),
  );
}

/** Problems first. Things that work or cannot be checked go last. Not set up counts as a problem only in the first two groups. */
export function problemsFirst(services: Service[]): Service[] {
  const order: State[] = ['problem', 'missing', 'set', 'unknown', 'working'];
  const rank = (s: Service) => (s.stops ? -1 : order.indexOf(s.state));
  return [...services].sort((a, b) => rank(a) - rank(b));
}

/* ---------- test alert ---------- */

export interface AlertResult {
  id: string;
  name: string;
  accepted: boolean;
  text: string;
}

/** Sends one message to the team's own channels, the same ones as alertTeam in src/lib/alerts.ts. Never to a customer. */
export async function sendTestAlert(env: Env, fetchFn: typeof fetch = fetch, timeoutMs = 5000): Promise<AlertResult[]> {
  const io: Io = { env, fetchFn, timeoutMs };
  const subject = 'Test alert from your dashboard';
  const text = `${subject}\n\nYou pressed "Send a test alert" in Connections. If you can read this, alerts reach you here. Nothing else to do.`;
  const jobs: Promise<AlertResult>[] = [];
  const add = (id: string, name: string, sent: Promise<Answer>, accepted: string, why: (a: Answer) => string | Promise<string>) =>
    jobs.push(
      sent.then(async (a) => {
        const good = isOk(a) && (id !== 'telegram' || a.body?.ok === true);
        const failed = a.status === 0 ? 'It did not answer in time. The alert may still arrive.' : a.status === 429 || a.status >= 500 ? 'It is busy or down. Try again in a few minutes.' : good ? '' : await why(a);
        return { id, name, accepted: good, text: good ? accepted : failed };
      }),
    );

  if (val(env, 'RESEND_API_KEY')) {
    add(
      'alert_email', 'Email',
      ask(io, 'https://api.resend.com/emails', { Authorization: `Bearer ${val(env, 'RESEND_API_KEY')}` }, {
        from: env.RESEND_FROM || 'Flowmanic <hello@flowmanic.tech>',
        to: [env.ORDER_ALERT_EMAIL || env.NOTIFICATION_EMAIL || 'hello@flowmanic.tech'],
        subject,
        text,
      }),
      'Resend accepted it. Look in your inbox, and in spam.',
      () => 'Resend refused it. Check the key, and that your domain is verified in Resend.',
    );
  }
  if (val(env, 'TELEGRAM_BOT_TOKEN') && val(env, 'TELEGRAM_CHAT_ID')) {
    add(
      'telegram', 'Telegram',
      ask(io, telegramUrl(env, 'sendMessage'), {}, { chat_id: val(env, 'TELEGRAM_CHAT_ID'), text }),
      'Telegram accepted it. Look in your chat.',
      (a) => whyTelegramRefused(io, a),
    );
  }
  for (const [id, name, setting, body] of [
    ['slack', 'Slack', 'SLACK_WEBHOOK_URL', { text }],
    ['discord', 'Discord', 'DISCORD_WEBHOOK_URL', { content: text, allowed_mentions: { parse: [] } }],
  ] as const) {
    const url = val(env, setting);
    if (!url) continue;
    const why = () => `${name} refused it. Make a new webhook address and save it as ${setting}.`;
    add(id, name, isHttps(url) ? ask(io, url, {}, body) : Promise.resolve({ status: 400, body: null }), `${name} accepted it. Look in the channel.`, why);
  }
  return Promise.all(jobs);
}
