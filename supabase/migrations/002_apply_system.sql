-- =============================================================================
-- Flowmanic apply system: Gmail connections, campaigns, jobs, matches, replies.
-- Safe to run more than once. Run after 001_careers_platform.sql.
-- Customers can only READ their own rows here. Every change goes through a server route.
-- =============================================================================

-- 1. Gmail connections. The refresh token is stored encrypted and is never readable from the browser.
create table if not exists public.gmail_connections (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  gmail_address text not null,
  refresh_token_enc text,
  scope text not null default '',
  status text not null default 'active' check (status in ('active', 'revoked', 'error')),
  last_error text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Campaigns: one per paid plan that includes applying.
create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  fulfillment_id uuid not null unique references public.service_fulfillments (id) on delete cascade,
  -- setup: something is still missing (resume approval, Gmail or preferences). paused: by the customer.
  -- stopped: by an admin, or because of a refund or too many bounces.
  status text not null default 'setup' check (status in ('setup', 'running', 'paused', 'stopped', 'done')),
  stop_reason text,
  roles text[] not null default '{}',
  locations text[] not null default '{}',
  remote_ok boolean not null default true,
  experience_years numeric not null default 0 check (experience_years between 0 and 50),
  excluded_companies text[] not null default '{}',
  -- Answers the customer gives once, reused for job-site forms. Keys: notice_period, current_ctc, expected_ctc, phone, linkedin, portfolio, why_me
  answers jsonb not null default '{}'::jsonb,
  -- The exact file that gets attached. Nothing is sent while resume_approved_at is null.
  resume_path text,
  resume_text text,
  resume_approved_at timestamptz,
  target integer not null default 100 check (target >= 0),
  first_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaigns_status_idx on public.campaigns (status);
create index if not exists campaigns_user_idx on public.campaigns (user_id);

-- 3. Jobs found from public sources or imported by an admin.
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_id text not null,
  title text not null,
  company text not null,
  company_key text not null,               -- lowercase letters and digits only, used to spot the same company twice
  location text not null default '',
  remote boolean not null default false,
  min_years numeric,
  max_years numeric,
  description text not null default '',
  apply_url text,
  apply_email text,                        -- only an address the job post itself gives for applications
  email_evidence text,                     -- the sentence in the post that gives the address, or who added it
  posted_at timestamptz,
  last_seen_at timestamptz not null default now(),
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (source, source_id),
  check (apply_email is null or email_evidence is not null)
);
create index if not exists jobs_open_idx on public.jobs (closed, last_seen_at desc);

-- 4. One matched job for one customer.
create table if not exists public.job_matches (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id),
  company_key text not null,
  score integer not null check (score between 0 and 100),
  reason text not null default '',
  channel text not null check (channel in ('email', 'link')),
  -- email: found -> ready (email written) -> sending -> sent | failed. link: found -> ready -> applied. Both: skipped.
  status text not null default 'found'
    check (status in ('found', 'ready', 'sending', 'sent', 'applied', 'skipped', 'failed')),
  to_email text,
  subject text,
  body text,
  answers jsonb not null default '[]'::jsonb,   -- link jobs: [{ "q": "...", "a": "..." }]
  reply_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  gmail_message_id text,
  error text,
  shown_on date,                                -- link jobs: the day it was put on the customer's list
  claimed_at timestamptz,
  sent_at timestamptz,                          -- when the email left, or when the customer said they applied
  outcome text not null default 'none' check (outcome in ('none', 'replied', 'interview', 'rejected', 'bounced')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, job_id)
);
-- The same company address is emailed at most once per customer campaign
create unique index if not exists job_matches_one_email_per_address
  on public.job_matches (campaign_id, lower(to_email)) where to_email is not null and status <> 'skipped';
create index if not exists job_matches_work_idx on public.job_matches (campaign_id, channel, status);
create index if not exists job_matches_user_idx on public.job_matches (user_id, sent_at desc);

-- 5. Replies recorded from the reply address.
create table if not exists public.replies (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null unique,
  match_id uuid not null references public.job_matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  from_email text not null,
  from_name text,
  subject text not null default '',
  body_text text not null default '',
  kind text not null default 'reply' check (kind in ('reply', 'auto', 'bounce', 'optout')),
  attachment_names text[] not null default '{}',
  received_at timestamptz not null default now(),
  forwarded_at timestamptz,
  read_at timestamptz
);
create index if not exists replies_user_idx on public.replies (user_id, received_at desc);

-- 6. Addresses that must never be emailed again, for any customer.
create table if not exists public.do_not_email (
  email text primary key check (email = lower(email)),
  reason text not null default '',
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['gmail_connections', 'campaigns', 'job_matches'] loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.handle_updated_at()', t, t);
  end loop;
  foreach t in array array['gmail_connections', 'campaigns', 'jobs', 'job_matches', 'replies', 'do_not_email'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists "campaigns_select_own_or_admin" on public.campaigns;
create policy "campaigns_select_own_or_admin" on public.campaigns for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "job_matches_select_own_or_admin" on public.job_matches;
create policy "job_matches_select_own_or_admin" on public.job_matches for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "replies_select_own_or_admin" on public.replies;
create policy "replies_select_own_or_admin" on public.replies for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "jobs_select_matched_or_admin" on public.jobs;
create policy "jobs_select_matched_or_admin" on public.jobs for select using (
  public.is_admin() or exists (select 1 from public.job_matches m where m.job_id = jobs.id and m.user_id = auth.uid())
);
grant select on public.campaigns, public.job_matches, public.replies, public.jobs to authenticated;
-- gmail_connections and do_not_email: no access from the browser at all.

-- 7. Claim one email to send. Checks every rule again inside one transaction, so two runs at
-- the same moment can never send the same email or go over a limit. Limits are per customer
-- (per Gmail), not per campaign, and one company address gets at most 3 of our emails a day.
create index if not exists job_matches_recipient_idx on public.job_matches (lower(to_email), claimed_at) where claimed_at is not null;

create or replace function public.claim_next_email(p_campaign uuid, p_daily_limit integer)
returns setof public.job_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.campaigns;
  v_day timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v_done integer;
  v_today integer;
  v_id uuid;
  v_to text;
begin
  select * into c from public.campaigns where id = p_campaign;
  if not found then return; end if;
  -- One claim at a time per Gmail, even when a customer has two plans
  perform 1 from public.gmail_connections g
    where g.user_id = c.user_id and g.status = 'active' and g.refresh_token_enc is not null for update;
  if not found then return; end if;
  select * into c from public.campaigns where id = p_campaign for update;
  if c.status <> 'running' or c.resume_approved_at is null or c.resume_path is null then return; end if;

  -- 'sending' counts too: an email with an unknown result is treated as sent. Links count once shown.
  select count(*) into v_done from public.job_matches
    where campaign_id = c.id and (status in ('sending', 'sent', 'applied') or (channel = 'link' and shown_on is not null and status <> 'skipped'));
  select count(*) into v_today from public.job_matches
    where user_id = c.user_id and channel = 'email' and claimed_at >= v_day;
  if v_done >= c.target or v_today >= least(greatest(coalesce(p_daily_limit, 0), 0), 40) then return; end if;

  for v_id, v_to in
    select m.id, lower(m.to_email)
      from public.job_matches m join public.jobs j on j.id = m.job_id
     where m.campaign_id = c.id and m.channel = 'email' and m.status = 'ready'
       and m.to_email is not null and m.subject is not null and m.body is not null
       and not j.closed
       and not exists (select 1 from public.do_not_email d where d.email = lower(m.to_email))
       and not exists (select 1 from public.job_matches o where o.user_id = c.user_id and o.id <> m.id
                         and lower(o.to_email) = lower(m.to_email) and o.status in ('sending', 'sent'))
       and (select count(*) from public.job_matches o where lower(o.to_email) = lower(m.to_email) and o.claimed_at >= v_day) < 3
     order by (m.claimed_at is not null), m.score desc, m.created_at
     limit 5 for update of m skip locked
  loop
    -- Two customers writing to the same company at the same moment: only one passes at a time
    if pg_try_advisory_xact_lock(hashtext('to:' || v_to)) then
      return query update public.job_matches set status = 'sending', claimed_at = now(), error = null where id = v_id returning *;
      return;
    end if;
  end loop;
end;
$$;
revoke all on function public.claim_next_email(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_next_email(uuid, integer) to service_role;
