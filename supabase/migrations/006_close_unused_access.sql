-- Closes database access that no page and no server route uses. Run after 005. Safe to run again.
-- 001 and 002 open some of it again, so run this file again after either of them.
-- The server's own access (service role) is not touched: /admin, payments and the scheduler work through that.
begin;

-- 1. The admin role alone opens nothing here any more. /admin asks for the role and the owner's email, and then
-- reads and changes everything through the server. Each signed-in person keeps their own rows.
drop policy if exists "profiles_admin_all" on public.profiles;
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select using (id = auth.uid());

drop policy if exists "orders_admin_all" on public.orders;
drop policy if exists "orders_select_own_or_admin" on public.orders;
drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own" on public.orders for select using (user_id = auth.uid());

drop policy if exists "fulfillments_admin_all" on public.service_fulfillments;
drop policy if exists "fulfillments_select_own_or_admin" on public.service_fulfillments;
drop policy if exists "fulfillments_select_own" on public.service_fulfillments;
create policy "fulfillments_select_own" on public.service_fulfillments for select using (user_id = auth.uid());

drop policy if exists "job_apps_admin_all" on public.job_applications_log;
drop policy if exists "job_apps_select_own_or_admin" on public.job_applications_log;
drop policy if exists "job_apps_select_own" on public.job_applications_log;
create policy "job_apps_select_own" on public.job_applications_log for select using (user_id = auth.uid());

-- Everyone can still read the plans. Prices and discount codes are changed by the server or in Supabase itself.
drop policy if exists "plans_admin_write" on public.plans;
drop policy if exists "coupons_admin_all" on public.coupons;
revoke insert, update, delete on public.plans, public.job_applications_log from authenticated;
revoke select, insert, update, delete on public.coupons from authenticated;

-- 2. The matched jobs tables. The dashboard gets them from the server, which leaves out what customers should not see.
revoke select on public.campaigns, public.job_matches, public.replies, public.jobs from authenticated;

-- 3. Files. The site always uploads under a new name, and never replaces or deletes a file from the browser.
drop policy if exists "resumes_user_update_own" on storage.objects;
drop policy if exists "resumes_admin_delete" on storage.objects;

commit;
