-- Cloud playout foundation for Reckless Records Studio.
-- Additive only: does not alter existing rows or change existing policies.
-- The cloud agent must use a server-side service_role secret; never ship it
-- in the Electron renderer or desktop application.

begin;

-- Enrich the existing library without changing the current upload contract.
alter table public.music_tracks
  add column if not exists duration_ms bigint,
  add column if not exists bpm numeric(6,2),
  add column if not exists musical_key text,
  add column if not exists energy smallint,
  add column if not exists is_explicit boolean not null default false,
  add column if not exists fingerprint text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='music_tracks_duration_ms_check') then
    alter table public.music_tracks add constraint music_tracks_duration_ms_check
      check (duration_ms is null or duration_ms > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='music_tracks_bpm_check') then
    alter table public.music_tracks add constraint music_tracks_bpm_check
      check (bpm is null or bpm between 30 and 300);
  end if;
  if not exists (select 1 from pg_constraint where conname='music_tracks_energy_check') then
    alter table public.music_tracks add constraint music_tracks_energy_check
      check (energy is null or energy between 1 and 10);
  end if;
end $$;

create index if not exists music_tracks_rotation_active_idx
  on public.music_tracks(rotation, created_at desc) where is_active;
create index if not exists music_tracks_fingerprint_idx
  on public.music_tracks(fingerprint) where fingerprint is not null;

-- One row per playout host/worker. Credentials and stream secrets are not stored here.
create table if not exists public.playout_nodes (
  id uuid primary key default gen_random_uuid(),
  node_key text not null unique,
  display_name text not null,
  status text not null default 'offline'
    check (status in ('online','degraded','offline','maintenance')),
  software_version text,
  last_heartbeat_at timestamptz,
  current_track_id uuid references public.music_tracks(id) on delete set null,
  current_started_at timestamptz,
  metrics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Durable queue. The cloud agent claims the next eligible row and updates
-- status using server-side service_role credentials.
create table if not exists public.playout_queue (
  id uuid primary key default gen_random_uuid(),
  track_id uuid references public.music_tracks(id) on delete set null,
  item_type text not null default 'track'
    check (item_type in ('track','jingle','advertisement','sweeper','emergency')),
  title text not null,
  artist text,
  object_bucket text not null default 'rr-audio',
  object_path text,
  scheduled_for timestamptz,
  priority smallint not null default 50 check (priority between 0 and 100),
  status text not null default 'queued'
    check (status in ('queued','claimed','playing','played','skipped','failed','cancelled')),
  source text not null default 'manual'
    check (source in ('manual','autodj','schedule','advertisement','emergency')),
  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  claimed_by_node uuid references public.playout_nodes(id) on delete set null,
  claimed_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists playout_queue_due_idx
  on public.playout_queue(status, scheduled_for, priority desc, created_at)
  where status in ('queued','claimed');
create index if not exists playout_queue_track_idx
  on public.playout_queue(track_id) where track_id is not null;

-- Recurring weekly schedule slots, stored in the station's IANA timezone.
create table if not exists public.playout_schedule_slots (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  timezone text not null default 'Europe/Berlin',
  title text not null,
  slot_type text not null default 'autodj'
    check (slot_type in ('live_show','autodj','special','maintenance')),
  show_id uuid references public.shows(id) on delete set null,
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists playout_schedule_active_idx
  on public.playout_schedule_slots(weekday, starts_at) where is_active;

-- Immutable operational events from the cloud worker. Detailed listener
-- history remains in play_events; this table records machine/queue lifecycle.
create table if not exists public.playout_events (
  id bigint generated always as identity primary key,
  node_id uuid references public.playout_nodes(id) on delete set null,
  queue_item_id uuid references public.playout_queue(id) on delete set null,
  event_type text not null
    check (event_type in ('heartbeat','connected','disconnected','track_started',
      'track_finished','queue_claimed','queue_failed','fallback_started','error')),
  occurred_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);

create index if not exists playout_events_occurred_idx
  on public.playout_events(occurred_at desc);
create index if not exists playout_events_node_idx
  on public.playout_events(node_id, occurred_at desc);

-- Control plane commands. Staff may enqueue commands; only the trusted
-- cloud worker should consume/update them through the server-side API.
create table if not exists public.playout_commands (
  id uuid primary key default gen_random_uuid(),
  command text not null
    check (command in ('start','stop','skip','reload_queue','set_fallback','maintenance')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending','processing','completed','failed','cancelled')),
  requested_by uuid references auth.users(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  result jsonb not null default '{}'::jsonb,
  error_message text
);

create index if not exists playout_commands_pending_idx
  on public.playout_commands(status, requested_at) where status='pending';

-- Enable RLS on every new public table.
alter table public.playout_nodes enable row level security;
alter table public.playout_queue enable row level security;
alter table public.playout_schedule_slots enable row level security;
alter table public.playout_events enable row level security;
alter table public.playout_commands enable row level security;

-- Signed-in staff can inspect node/queue/events. Queue and schedule editing is
-- limited to staff; control commands require content-management permissions.
drop policy if exists "staff read playout nodes" on public.playout_nodes;
create policy "staff read playout nodes" on public.playout_nodes
  for select to authenticated using (public.is_staff());

drop policy if exists "staff read playout queue" on public.playout_queue;
create policy "staff read playout queue" on public.playout_queue
  for select to authenticated using (public.is_staff());
drop policy if exists "staff manage playout queue" on public.playout_queue;
create policy "staff manage playout queue" on public.playout_queue
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff read playout schedule" on public.playout_schedule_slots;
create policy "staff read playout schedule" on public.playout_schedule_slots
  for select to authenticated using (public.is_staff());
drop policy if exists "content managers manage playout schedule" on public.playout_schedule_slots;
create policy "content managers manage playout schedule" on public.playout_schedule_slots
  for all to authenticated using (public.can_manage_content())
  with check (public.can_manage_content());

drop policy if exists "staff read playout events" on public.playout_events;
create policy "staff read playout events" on public.playout_events
  for select to authenticated using (public.is_staff());

drop policy if exists "content managers create playout commands" on public.playout_commands;
create policy "content managers create playout commands" on public.playout_commands
  for insert to authenticated with check (
    public.can_manage_content() and requested_by = (select auth.uid())
  );
drop policy if exists "staff read playout commands" on public.playout_commands;
create policy "staff read playout commands" on public.playout_commands
  for select to authenticated using (public.is_staff());

commit;
