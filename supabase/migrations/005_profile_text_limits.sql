-- Caps the text one customer can keep in their profile. 2000 matches what the checkout already cuts long answers to.
-- Safe to run again.

-- Sign-up text is cut instead of refused, so a long name can never stop someone from getting an account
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
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 200),
    left(coalesce(new.raw_user_meta_data ->> 'whatsapp_number', ''), 40)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

alter table public.profiles drop constraint if exists profiles_text_limits;
alter table public.profiles add constraint profiles_text_limits check (
  char_length(coalesce(full_name, '')) <= 2000
  and char_length(coalesce(whatsapp_number, '')) <= 2000
  and char_length(coalesce(experience_level, '')) <= 2000
  and char_length(coalesce(expected_ctc, '')) <= 2000
  and char_length(coalesce(linkedin_url, '')) <= 2000
  and char_length(coalesce(naukri_profile_url, '')) <= 2000
  and char_length(coalesce(current_resume_path, '')) <= 2000
  and char_length(array_to_string(target_roles, ',', '-')) <= 2000
  and char_length(array_to_string(preferred_locations, ',', '-')) <= 2000
);
