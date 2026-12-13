-- Atomic queue claiming and lifecycle RPCs for the cloud playout worker.
-- Depends on 20261214000200_cloud_playout_foundation.sql.
-- All RPCs are service-role only; never expose the service key to clients.

begin;

create or replace function public.claim_next_playout_item(
  p_node_id uuid,
  p_lease_seconds integer default 300
)
returns setof public.playout_queue
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required' using errcode = '42501';
  end if;
  if p_lease_seconds < 60 or p_lease_seconds > 1800 then
    raise exception 'lease must be between 60 and 1800 seconds' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.playout_nodes n
    where n.id = p_node_id and n.status in ('online','degraded')
  ) then
    raise exception 'playout node is not registered and online' using errcode = '22023';
  end if;

  -- Release only expired claims, never items already marked as playing.
  update public.playout_queue q
     set status = 'queued',
         claimed_by_node = null,
         claimed_at = null,
         error_message = 'Claim lease expired before playback started',
         updated_at = pg_catalog.now()
   where q.status = 'claimed'
     and q.claimed_at < pg_catalog.now() - pg_catalog.make_interval(secs => p_lease_seconds);

  return query
  with candidate as (
    select q.id
      from public.playout_queue q
     where q.status = 'queued'
       and (q.scheduled_for is null or q.scheduled_for <= pg_catalog.now())
     order by q.priority desc, q.scheduled_for asc nulls first, q.created_at asc
     for update skip locked
     limit 1
  ),
  claimed as (
    update public.playout_queue q
       set status = 'claimed',
           claimed_by_node = p_node_id,
           claimed_at = pg_catalog.now(),
           updated_at = pg_catalog.now(),
           error_message = null
      from candidate c
     where q.id = c.id
    returning q.*
  )
  select * from claimed;
end;
$$;

create or replace function public.start_playout_item(
  p_queue_item_id uuid,
  p_node_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.playout_queue%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required' using errcode = '42501';
  end if;

  update public.playout_queue q
     set status = 'playing',
         started_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where q.id = p_queue_item_id
     and q.claimed_by_node = p_node_id
     and q.status = 'claimed'
  returning q.* into v_item;

  if not found then return false; end if;

  insert into public.playout_events(node_id, queue_item_id, event_type, details)
  values (p_node_id, p_queue_item_id, 'track_started',
          pg_catalog.jsonb_build_object('title', v_item.title, 'item_type', v_item.item_type));
  update public.playout_nodes
     set current_track_id = v_item.track_id,
         current_started_at = pg_catalog.now(),
         last_heartbeat_at = pg_catalog.now(),
         status = 'online',
         updated_at = pg_catalog.now()
   where id = p_node_id;
  return true;
end;
$$;

create or replace function public.finish_playout_item(
  p_queue_item_id uuid,
  p_node_id uuid,
  p_outcome text,
  p_error_message text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.playout_queue%rowtype;
  v_event text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role required' using errcode = '42501';
  end if;
  if p_outcome not in ('played','skipped','failed') then
    raise exception 'invalid outcome' using errcode = '22023';
  end if;

  update public.playout_queue q
     set status = p_outcome,
         completed_at = pg_catalog.now(),
         updated_at = pg_catalog.now(),
         error_message = case when p_outcome = 'failed'
           then pg_catalog.left(coalesce(p_error_message, 'Playback failed'), 1000)
           else null end
   where q.id = p_queue_item_id
     and q.claimed_by_node = p_node_id
     and q.status in ('claimed','playing')
  returning q.* into v_item;

  if not found then return false; end if;

  v_event := case when p_outcome = 'failed' then 'queue_failed' else 'track_finished' end;
  insert into public.playout_events(node_id, queue_item_id, event_type, details)
  values (p_node_id, p_queue_item_id, v_event,
          pg_catalog.jsonb_build_object('outcome', p_outcome, 'error', p_error_message));
  update public.playout_nodes
     set current_track_id = null,
         current_started_at = null,
         updated_at = pg_catalog.now()
   where id = p_node_id and current_track_id is not distinct from v_item.track_id;
  return true;
end;
$$;

revoke all on function public.claim_next_playout_item(uuid, integer) from public, anon, authenticated;
revoke all on function public.start_playout_item(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_playout_item(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_next_playout_item(uuid, integer) to service_role;
grant execute on function public.start_playout_item(uuid, uuid) to service_role;
grant execute on function public.finish_playout_item(uuid, uuid, text, text) to service_role;

commit;

-- Verify grants after applying:
-- select routine_name, grantee, privilege_type
-- from information_schema.routine_privileges
-- where routine_schema='public'
--   and routine_name in ('claim_next_playout_item','start_playout_item','finish_playout_item')
-- order by routine_name, grantee;
