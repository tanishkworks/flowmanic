-- One number per day per thing counted (visits, resume checks, rewrite button). Nothing about the visitor is stored.
-- Safe to run again.
create table if not exists public.site_counts (
  day date not null,
  name text not null check (char_length(name) <= 40),
  total integer not null default 0,
  primary key (day, name)
);
alter table public.site_counts enable row level security;
revoke all on public.site_counts from public, anon, authenticated;
grant select on public.site_counts to service_role;

-- The day changes at midnight in India. Only the server may call this.
create or replace function public.count_one(what text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.site_counts (day, name, total)
  values ((now() at time zone 'Asia/Kolkata')::date, what, 1)
  on conflict (day, name) do update set total = public.site_counts.total + 1;
$$;
revoke all on function public.count_one(text) from public, anon, authenticated;
grant execute on function public.count_one(text) to service_role;
