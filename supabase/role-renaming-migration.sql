-- Reckless Records Studio: migrate internal profile roles to the new role model
-- Run once in Supabase Dashboard -> SQL Editor after deploying the matching app release.
begin;

alter table public.profiles drop constraint if exists profiles_role_check;

update public.profiles
set role = case role
  when 'owner' then 'management'
  when 'editor' then 'redaktion'
  when 'viewer' then 'besucher'
  else role
end
where role in ('owner','editor','viewer');

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('management','admin','technik','redaktion','dj','besucher'));

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_user_role() in ('management','admin','technik','redaktion','dj'), false)
$$;

create or replace function public.can_manage_content()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_user_role() in ('management','admin','technik','redaktion'), false)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_user_role() in ('management','admin'), false)
$$;

commit;
