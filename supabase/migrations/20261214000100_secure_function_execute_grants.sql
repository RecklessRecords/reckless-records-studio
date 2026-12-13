-- Align the deployed auth-user trigger with profiles_role_check.
-- The live CHECK constraint allows 'besucher' but not 'viewer'. The current
-- trigger used 'viewer', which would reject new profile inserts.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    'besucher'
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$function$;

-- Tighten EXECUTE privileges on SECURITY DEFINER functions.
-- RLS policies still need the role helpers for signed-in requests, so those
-- functions remain executable by authenticated/service_role, never anon/PUBLIC.
-- Trigger/event-trigger functions are invoked by PostgreSQL, not through PostgREST.

begin;

revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.can_manage_content() from public, anon;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.can_manage_content() to authenticated, service_role;

revoke all on function public.mark_team_message_read(uuid) from public, anon;
grant execute on function public.mark_team_message_read(uuid) to authenticated, service_role;

-- These functions are attached to database triggers. No client role needs
-- direct EXECUTE permission for them.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- Align private finance RLS with the role values allowed by profiles_role_check.
-- The deployed UI grants finance access to management/admin, but the live
-- policies checked for owner/admin; 'owner' is not an allowed profile role.
drop policy if exists "finance owner admin delete" on public.finance_entries;
drop policy if exists "finance owner admin insert" on public.finance_entries;
drop policy if exists "finance owner admin read" on public.finance_entries;
drop policy if exists "finance owner admin update" on public.finance_entries;

create policy "finance management admin read" on public.finance_entries
  for select to authenticated
  using (public.current_user_role() in ('management','admin'));
create policy "finance management admin insert" on public.finance_entries
  for insert to authenticated
  with check (public.current_user_role() in ('management','admin'));
create policy "finance management admin update" on public.finance_entries
  for update to authenticated
  using (public.current_user_role() in ('management','admin'))
  with check (public.current_user_role() in ('management','admin'));
create policy "finance management admin delete" on public.finance_entries
  for delete to authenticated
  using (public.current_user_role() in ('management','admin'));

commit;

-- Post-deployment verification (expected: anon=false for all seven; the four
-- role helpers and mark_team_message_read remain executable by authenticated).
select
  p.proname,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'current_user_role','is_staff','is_admin','can_manage_content',
    'mark_team_message_read','handle_new_user','rls_auto_enable'
  )
order by p.proname;
