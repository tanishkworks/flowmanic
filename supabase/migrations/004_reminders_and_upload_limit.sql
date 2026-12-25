-- Remembers which deadline the owner was last reminded about, and limits how many files one customer can upload.
-- Safe to run again.
alter table public.orders add column if not exists due_told text;
alter table public.service_fulfillments add column if not exists due_told text;

-- True while the signed-in customer has uploaded fewer than 10 files in a day and 40 in all.
-- The numbers are repeated in src/lib/supabase/upload-problem.ts.
create or replace function public.may_upload()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 40 and count(*) filter (where created_at > now() - interval '1 day') < 10
  from storage.objects
  where bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] in ('uploads', 'payment_proofs');
$$;
revoke all on function public.may_upload() from public, anon;
grant execute on function public.may_upload() to authenticated;

drop policy if exists "resumes_user_upload_own" on storage.objects;
create policy "resumes_user_upload_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'resumes'
    and (
      (
        (storage.foldername(name))[1] = auth.uid()::text
        and (storage.foldername(name))[2] in ('uploads', 'payment_proofs')
        and public.may_upload()
      )
      or public.is_admin()
    )
  );
