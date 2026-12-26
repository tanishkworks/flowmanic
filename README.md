# Flowmanic

Flowmanic ([flowmanic.tech](https://flowmanic.tech)) rewrites a candidate's resume so hiring software can read it. A free check shows people what software reads. Finding matched jobs comes later. It is built for Indian freshers and people with 0–2 years of experience.

## Plans

| Plan | Price |
|---|---|
| Free resume check | ₹0 |
| Resume rewrite | ₹499 |
| Matched jobs | ₹199 |
| Rewrite and matched jobs | ₹599 |

The two matched jobs plans say "Opening soon" until `NEXT_PUBLIC_APPLICATIONS_OPEN=true`.

Prices live in two places that must match: `src/config/brand.ts` (what the site shows) and the `plans` table in Supabase (what customers are charged). Some page text also mentions prices.

## Run it on your computer

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev                  # http://localhost:3000
```

Without Supabase details the public pages work, and accounts and checkout say they are not open yet.

## Going live

Do these in order. "Settings" below means the environment variables of your hosting account. `.env.example` explains each one in a line. After changing settings, deploy the site again.

**1. Supabase (accounts, database, files)**

- Create a project. Open the SQL editor and run `supabase/migrations/001_careers_platform.sql`, then `supabase/migrations/002_apply_system.sql`, `supabase/migrations/003_server_makes_work.sql`, `supabase/migrations/004_reminders_and_upload_limit.sql`, `supabase/migrations/005_profile_text_limits.sql` and `supabase/migrations/006_close_unused_access.sql`. If you run 001 or 002 again later, run 005 and 006 again after it.
- Under Authentication, URL configuration, set the Site URL to your live address and add `https://YOUR-SITE/auth/callback` to the redirect URLs.
- Copy the project address, the public key and the secret key into the settings.
- Supabase can pause free projects, and then nothing is sent. Move to a paid plan before you sell.

**2. Your admin account**

- Sign up on your own site. In Supabase, open the `profiles` table and set `role` to `admin` in your row. You can now open `/admin`.
- Set up at least one alert channel (email, Telegram, Slack or Discord), so you hear about orders and problems.

**3. Google (the "Allow Gmail" button)**

- In Google Cloud, create a project and turn on the Gmail API.
- Fill in the consent screen: External, your logo, home page, `/privacy` and `/terms`. Add only these permissions: `openid`, `email` and `https://www.googleapis.com/auth/gmail.send`.
- Create an OAuth client of type "Web application" with the redirect address `https://YOUR-SITE/api/gmail/callback`. Put the client ID and secret in the settings.
- Make the token key: run `select encode(extensions.gen_random_bytes(32), 'base64');` in the Supabase SQL editor and save the result as `GMAIL_TOKEN_KEY`. Keep a copy somewhere safe.
- Set the app to "In production". In "Testing", the Gmail permission ends after 7 days.
- Send the app for Google's verification. You need to own the domain in Google Search Console and record a short video of the sign-in and sending. Until it is approved, customers see an "unverified app" warning, and only 100 people can ever connect.

**4. Resend (replies)**

- Add and verify the domain in `RESEND_FROM` for sending.
- Add a second domain that is only for replies, for example `reply.flowmanic.tech`. Turn on receiving and copy the DNS records Resend shows, including the MX record. Put them on the subdomain, never on the main domain, or your normal mail stops arriving. Set `INBOUND_REPLY_DOMAIN` to it.
- Create an API key with full access.
- Add a webhook to `https://YOUR-SITE/api/inbound/resend` for the event `email.received`. Save its signing secret as `RESEND_WEBHOOK_SECRET`.
- The free plan allows 100 emails a day. A reply uses two, one received and one forwarded. The paid plan starts at $20 a month for 50,000.

**5. Anthropic (AI)**

- Create a key in the Anthropic Console, add credit and set a monthly spending limit. Save the key as `ANTHROPIC_API_KEY`.

**6. Job sources**

- Get a free app ID and key from the Adzuna developer site, or list company job boards in `JOB_BOARDS`. You can do both.

**7. Razorpay (payments)**

- Sign up as "Individual / Unregistered business" if you have no registered company. Razorpay asks for your PAN, the mobile number linked to your KYC record, proof of address (DigiLocker, Aadhaar or passport) and your bank account number with IFSC.
- Give them your website for review. They ask for these pages:

| They ask for | Yours |
|---|---|
| Contact us | `/contact` |
| Pricing | `/#plans` |
| Terms and conditions | `/terms` |
| Privacy policy | `/privacy` |
| Cancellation and refunds | `/refund-policy` |
| Shipping policy | `/terms#delivery` (everything is delivered online) |
| About us | Missing. It is needed when you change your website later, so add one. |

- They also ask for a sample invoice, and for a test login if customers must sign in to pay. Here they must, so make an account for the reviewer.
- Create test keys and live keys, and put both in the settings. While `ordersOpen` in `src/config/siteMode.ts` is false, visitors cannot order, and an address in `ADMIN_EMAILS` can place a test order with the test keys. Set it to true once a test order was paid, confirmed and delivered.
- Add a webhook, once in Test Mode and once in Live Mode, to `https://YOUR-SITE/api/payments/razorpay/webhook` with the events `order.paid`, `payment.captured` and `refund.processed`. Make up a long password, type it in as the webhook secret and save the same one as `RAZORPAY_WEBHOOK_SECRET`. Use the same password for both webhooks.
- Leave payment capture on "Automatic", which is the default.
- Set `PAYMENT_PROVIDER=razorpay`. Until its live keys are in, customers pay by UPI to the ID in `UPI_ID`, and you approve each payment in `/admin`.

**8. The scheduler**

- Make a secret: run `select encode(extensions.gen_random_bytes(32), 'hex');` in the Supabase SQL editor. Save the result as `CRON_SECRET` in the settings and deploy.
- In the SQL editor, put the same secret and your site address into this and run it once:

```sql
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Kept encrypted in Supabase Vault
select vault.create_secret('PASTE-YOUR-CRON-SECRET', 'flowmanic_cron_secret');
select vault.create_secret('https://YOUR-SITE', 'flowmanic_site_url');

-- Sends emails: every 10 minutes
select cron.schedule('flowmanic-send', '*/10 * * * *', $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'flowmanic_site_url') || '/api/cron/send',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'flowmanic_cron_secret')),
    timeout_milliseconds := 60000
  );
$$);

-- Finds jobs and writes emails: every 30 minutes
select cron.schedule('flowmanic-jobs', '*/30 * * * *', $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'flowmanic_site_url') || '/api/cron/jobs',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'flowmanic_cron_secret')),
    timeout_milliseconds := 300000
  );
$$);

-- Clears the scheduler's old log once a week
select cron.schedule('flowmanic-cron-log', '0 20 * * 0', $$
  delete from cron.job_run_details where end_time < now() - interval '14 days';
$$);
```

- After 30 minutes, run `select status_code, error_msg, created from net._http_response order by created desc limit 10;`. You want 200. 401 means the two secrets differ, and 503 means a setting is missing.
- To change the secret later: `select vault.update_secret((select id from vault.secrets where name = 'flowmanic_cron_secret'), 'NEW-SECRET');` and update `CRON_SECRET` too.

**Backups**

- Every night at about 02:00 in India the site saves all customer and order rows as one file in the private `backups` folder in Supabase Storage. It keeps 14 days and tells you when a night fails.
- Not in it: passwords, the files customers upload, and the secret Gmail tokens. The folder is in the same Supabase project, so it helps when rows are deleted by mistake, not when the whole project is lost. Supabase's paid plan makes its own backups.
- To put deleted rows back, follow the steps at the top of `scripts/restore-backup.ts`. Rows that still exist are not changed.

**Publishing safely**

- Vercel runs all tests before it builds (`buildCommand` in `vercel.json`). When one fails, nothing is published and the old version stays online.
- When a published version misbehaves, open Deployments in Vercel and press Instant Rollback.

**9. Try it yourself**

- Set `NEXT_PUBLIC_APPLICATIONS_OPEN=true` and deploy.
- Buy the matched jobs plan with your own account and finish the setup. In `/admin`, import one job that uses a second email address of yours as the application address.
- Check that the email arrives, answer it, and see the answer in your dashboard and your inbox.
- Refund the payment in Razorpay and check that the campaign stops.

**10. Only you can supply these**

- Your legal name or business name, postal address and phone number. The policies leave them out, and payment companies and customers may ask for them.
- A named person for privacy complaints.
- A check of the terms, privacy and refund pages by a lawyer. They describe how the system works and are not legal advice.

## How an order works

1. The customer signs up, fills in the checkout form and pays. Razorpay payments are confirmed automatically. UPI payments wait for you in `/admin`.
2. A rewrite is done by you: upload the finished files in `/admin`.
3. For matched jobs, the customer sets preferences, approves the resume and allows Gmail once.
4. AI finds jobs. If a post gives an application email, an email goes out from the customer's Gmail, 10 a day at first and up to 40 later. Other jobs become links with answers ready.
5. Companies reply to an address on your reply domain. The reply is saved in the dashboard and forwarded to the customer.

## When an email cannot be delivered

Gmail puts the "address not found" notice in the customer's own inbox. Our permission can only send, so the site cannot see that notice. Such an email stays marked as sent unless someone records it as returned.

## The film on the first page

Every sheet, card, clip and pen on the desk was drawn once in Blender, from straight above, and saved as a small transparent picture in `public/film/`, together with its shadow (`-s`). `src/components/film/scene.ts` says where each one is at any moment of the story and what a camera above the desk sees; `Film.tsx` moves the pictures there while you scroll. The browser only shifts, turns and tilts them, so nothing heavy happens during scrolling and it needs no graphics engine.

- To change the motion: edit `scene.ts`. No drawing needed.
- To change how a paper looks: edit `scripts/film/tex.cjs` (the text on the papers) or `scripts/film/desk.py`, draw it again with `layers.py`, then run `pack.py`. `extra.py` draws the still pictures (price card, desk background, link preview).

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## The old agency site

The earlier automation agency pages are hidden. Setting `NEXT_PUBLIC_SITE_MODE=agency` brings them back.

## Google sign-in

- In Google Cloud, make a web client. Its JavaScript origin must be the site's address. Put its client ID in `googleClientId` in `src/config/siteMode.ts`. The ID is public.
- In Supabase, turn on the Google provider with the same client ID, and keep nonce checks on. No Google secret is needed, because the page uses Google's own button.
- Try it at `/signup?google=1`, then set `googleSignIn` to true to show it to everyone.
