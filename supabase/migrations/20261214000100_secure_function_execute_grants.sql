-- Tighten EXECUTE privileges on SECURITY DEFINER functions.
-- Apply only after reviewing the deployed definitions documented in
-- docs/SUPABASE-SECURITY-AUDIT-DE.md.
--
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
