-- =============================================================================
-- Flowmanic Careers Platform — Idempotent Supabase Migration
-- Tables: profiles, plans, coupons, orders, service_fulfillments, job_applications_log
-- Storage: resumes (private bucket with per-user folder RLS)
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Helper: updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  whatsapp_number text,
  role text not null default 'user' check (role in ('user', 'admin')),
  target_roles text[] not null default '{}',
  experience_level text,
  preferred_locations text[] not null default '{}',
  expected_ctc text,
  linkedin_url text,
  naukri_profile_url text,
  current_resume_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Helper function to check admin role safely (SECURITY DEFINER avoids RLS recursion)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Auto-create profile on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, whatsapp_number)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'whatsapp_number', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. plans (public read-only, admin write)
-- -----------------------------------------------------------------------------
create table if not exists public.plans (
  slug text primary key check (slug in ('free_audit', 'resume_remake', 'auto_apply_400', 'interview_bundle')),
  name text not null,
  price_inr integer not null check (price_inr >= 0),
  original_price_inr integer,
  features jsonb not null default '[]'::jsonb,
  checkout_url text,
  is_active boolean not null default true,
  weekly_slot_limit integer,
  created_at timestamptz not null default now()
);

insert into public.plans (slug, name, price_inr, original_price_inr, features, is_active, weekly_slot_limit)
values
  (
    'free_audit',
    'Free resume check',
    0,
    null,
    '["The exact text software reads from your resume", "What to fix, in order", "A comparison with any job post", "No account, and your file is never uploaded"]'::jsonb,
    true,
    null
  ),
  (
    'resume_remake',
    'Resume rewrite',
    499,
    null,
    '["One clean column that hiring software can read", "Words matched to job posts for your role", "You see the exact text hiring software reads, before and after", "A Word file you can edit, and a PDF", "One round of changes within 7 days"]'::jsonb,
    true,
    null
  ),
  (
    'auto_apply_400',
    'Matched jobs',
    199,
    null,
    '["Open jobs from company career pages, matched on role, city and experience", "A daily list of links with your answers ready to copy", "Every application in one dashboard"]'::jsonb,
    true,
    15
  ),
  (
    'interview_bundle',
    'Rewrite and matched jobs',
    599,
    698,
    '["Everything in the resume rewrite", "Everything in the matched jobs plan", "The search starts after you approve the resume"]'::jsonb,
    true,
    15
  )
on conflict (slug) do update set
  name = excluded.name,
  price_inr = excluded.price_inr,
  original_price_inr = excluded.original_price_inr,
  features = excluded.features,
  is_active = excluded.is_active,
  weekly_slot_limit = excluded.weekly_slot_limit;

-- -----------------------------------------------------------------------------
-- 4. coupons (DB-backed optional checkout discount codes)
-- -----------------------------------------------------------------------------
create table if not exists public.coupons (
  code text primary key,
  discount_inr integer not null check (discount_inr >= 0),
  discount_percent integer check (discount_percent is null or (discount_percent >= 0 and discount_percent <= 100)),
  min_order_inr integer not null default 0,
  max_uses integer,
  used_count integer not null default 0,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- Counts one coupon use. Called by the server once, when an order becomes paid.
create or replace function public.redeem_coupon(p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.coupons set used_count = used_count + 1 where code = p_code;
$$;

revoke all on function public.redeem_coupon(text) from public, anon, authenticated;
grant execute on function public.redeem_coupon(text) to service_role;

-- -----------------------------------------------------------------------------
-- 5. orders (100% provider-agnostic)
-- -----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_slug text not null references public.plans (slug),
  amount_inr integer not null check (amount_inr >= 0),
  currency text not null default 'INR',
  coupon_code text,
  payment_provider text not null default 'upi_verified',
  provider_order_id text unique,
  provider_payment_id text,
  payment_reference text,
  payment_proof_path text,
  raw_webhook_payload jsonb,
  intake_data jsonb not null default '{}'::jsonb,
  status text not null default 'created'
    check (status in ('created', 'pending_verification', 'paid', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists orders_user_id_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 6. service_fulfillments
-- -----------------------------------------------------------------------------
create table if not exists public.service_fulfillments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  service_type text not null
    check (service_type in ('free_audit', 'resume_remake', 'auto_apply_400', 'interview_bundle')),
  intake_data jsonb not null default '{}'::jsonb,
  status text not null default 'submitted'
    check (status in ('submitted', 'in_review', 'in_progress', 'completed')),
  ats_score_before integer check (ats_score_before is null or (ats_score_before >= 0 and ats_score_before <= 100)),
  ats_score_after integer check (ats_score_after is null or (ats_score_after >= 0 and ats_score_after <= 100)),
  audit_notes jsonb,
  audit_pdf_path text,
  delivered_resume_path text,
  delivered_docx_path text,
  applications_target integer not null default 0,
  applications_completed integer not null default 0,
  live_tracker_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.service_fulfillments add column if not exists delivered_docx_path text;

-- One paid order can only ever create one fulfillment, even if a webhook and an admin act together
create unique index if not exists fulfillments_order_id_key on public.service_fulfillments (order_id);

drop trigger if exists service_fulfillments_updated_at on public.service_fulfillments;
create trigger service_fulfillments_updated_at
  before update on public.service_fulfillments
  for each row execute function public.handle_updated_at();

create index if not exists fulfillments_user_id_idx on public.service_fulfillments (user_id, created_at desc);
create index if not exists fulfillments_status_idx on public.service_fulfillments (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 7. job_applications_log
-- -----------------------------------------------------------------------------
create table if not exists public.job_applications_log (
  id uuid primary key default gen_random_uuid(),
  fulfillment_id uuid not null references public.service_fulfillments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  company_name text not null,
  job_title text not null,
  platform text not null default 'Email' check (platform in ('Email', 'LinkedIn', 'Naukri', 'Wellfound', 'Other')),
  job_url text,
  status text not null default 'applied' check (status in ('applied', 'viewed', 'interview', 'rejected')),
  applied_at timestamptz not null default now()
);

create index if not exists job_apps_user_id_idx on public.job_applications_log (user_id, applied_at desc);
create index if not exists job_apps_fulfillment_id_idx on public.job_applications_log (fulfillment_id);

-- -----------------------------------------------------------------------------
-- 8. Row-Level Security (RLS)
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.service_fulfillments enable row level security;
alter table public.job_applications_log enable row level security;

-- profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_safe" on public.profiles;
create policy "profiles_update_own_safe" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- plans
drop policy if exists "plans_public_read" on public.plans;
create policy "plans_public_read" on public.plans
  for select using (true);

drop policy if exists "plans_admin_write" on public.plans;
create policy "plans_admin_write" on public.plans
  for all using (public.is_admin()) with check (public.is_admin());

-- coupons
drop policy if exists "coupons_admin_all" on public.coupons;
create policy "coupons_admin_all" on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

-- orders: customers can ONLY read their own orders. Creating an order, submitting payment proof
-- and marking an order paid all go through server routes that use the service-role key, so a
-- customer can never choose their own price or status.
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "orders_insert_own_created" on public.orders;
drop policy if exists "orders_user_submit_proof" on public.orders;

drop policy if exists "orders_admin_all" on public.orders;
create policy "orders_admin_all" on public.orders
  for all using (public.is_admin()) with check (public.is_admin());

-- service_fulfillments
drop policy if exists "fulfillments_select_own_or_admin" on public.service_fulfillments;
create policy "fulfillments_select_own_or_admin" on public.service_fulfillments
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "fulfillments_insert_free_audit" on public.service_fulfillments;
create policy "fulfillments_insert_free_audit" on public.service_fulfillments
  for insert with check (
    user_id = auth.uid()
    and service_type = 'free_audit'
    and status = 'submitted'
    and order_id is null
    and applications_target = 0
    and applications_completed = 0
    and ats_score_before is null
    and ats_score_after is null
    and audit_notes is null
    and audit_pdf_path is null
    and delivered_resume_path is null
    and delivered_docx_path is null
    and live_tracker_url is null
  );

drop policy if exists "fulfillments_admin_all" on public.service_fulfillments;
create policy "fulfillments_admin_all" on public.service_fulfillments
  for all using (public.is_admin()) with check (public.is_admin());

-- job_applications_log
drop policy if exists "job_apps_select_own_or_admin" on public.job_applications_log;
create policy "job_apps_select_own_or_admin" on public.job_applications_log
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "job_apps_admin_all" on public.job_applications_log;
create policy "job_apps_admin_all" on public.job_applications_log
  for all using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 8b. Table permissions
-- Supabase no longer exposes new public tables to the API by default, so they are granted here.
-- The policies above still decide which rows each person can see or change.
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

revoke all on
  public.profiles, public.plans, public.coupons, public.orders,
  public.service_fulfillments, public.job_applications_log
from anon, authenticated;

grant select on public.plans to anon, authenticated;
grant insert, update, delete on public.plans to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;
grant select on public.profiles to authenticated;
-- Not email or role: replies from employers are forwarded to that address
grant update (full_name, whatsapp_number, target_roles, experience_level, preferred_locations, expected_ctc,
  linkedin_url, naukri_profile_url, current_resume_path) on public.profiles to authenticated;
grant select on public.orders to authenticated;
grant select, insert, update, delete on public.service_fulfillments to authenticated;
grant select, insert, update, delete on public.job_applications_log to authenticated;

grant select, insert, update, delete on
  public.profiles, public.plans, public.coupons, public.orders,
  public.service_fulfillments, public.job_applications_log
to service_role;

-- -----------------------------------------------------------------------------
-- 9. Private Storage Bucket: resumes
-- Path convention:
--   {user_id}/uploads/{filename}
--   {user_id}/deliverables/{filename}
--   {user_id}/payment_proofs/{filename}
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  5242880,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880;

drop policy if exists "resumes_user_read_own" on storage.objects;
create policy "resumes_user_read_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'resumes'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "resumes_user_upload_own" on storage.objects;
create policy "resumes_user_upload_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'resumes'
    and (
      (
        (storage.foldername(name))[1] = auth.uid()::text
        and (storage.foldername(name))[2] in ('uploads', 'payment_proofs')
      )
      or public.is_admin()
    )
  );

drop policy if exists "resumes_user_update_own" on storage.objects;
create policy "resumes_user_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'resumes'
    and (
      (
        (storage.foldername(name))[1] = auth.uid()::text
        and (storage.foldername(name))[2] in ('uploads', 'payment_proofs')
      )
      or public.is_admin()
    )
  );

drop policy if exists "resumes_admin_delete" on storage.objects;
create policy "resumes_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'resumes' and public.is_admin());
