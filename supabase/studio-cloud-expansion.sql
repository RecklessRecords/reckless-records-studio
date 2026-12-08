-- Reckless Records Studio: shared production workspace + AI audio jobs
create extension if not exists pgcrypto;

alter table public.shows add column if not exists updated_at timestamptz not null default now();
alter table public.shows add column if not exists is_deleted boolean not null default false;
create index if not exists shows_schedule_idx on public.shows(show_date, start_time);

create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  client text not null,
  spot_length_seconds integer not null default 30 check (spot_length_seconds between 5 and 600),
  starts_on date not null,
  ends_on date not null,
  time_window text,
  spots_per_day integer not null default 1 check (spots_per_day between 1 and 100),
  status text not null default 'draft',
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
alter table public.ad_campaigns enable row level security;
drop policy if exists "staff read ad campaigns" on public.ad_campaigns;
create policy "staff read ad campaigns" on public.ad_campaigns for select to authenticated using (public.is_staff());
drop policy if exists "content staff manage ad campaigns" on public.ad_campaigns;
create policy "content staff manage ad campaigns" on public.ad_campaigns for all to authenticated using (public.can_manage_content()) with check (public.can_manage_content());

create table if not exists public.audio_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  prompt_text text not null,
  kind text not null default 'station',
  style text,
  voice text,
  duration_label text,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  error_message text,
  media_asset_id uuid references public.media_assets(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.audio_generation_jobs enable row level security;
drop policy if exists "users read own audio jobs" on public.audio_generation_jobs;
create policy "users read own audio jobs" on public.audio_generation_jobs for select to authenticated using (created_by = auth.uid() or public.is_admin());
drop policy if exists "staff create audio jobs" on public.audio_generation_jobs;
create policy "staff create audio jobs" on public.audio_generation_jobs for insert to authenticated with check (created_by = auth.uid() and public.is_staff());
drop policy if exists "staff update own audio jobs" on public.audio_generation_jobs;
create policy "staff update own audio jobs" on public.audio_generation_jobs for update to authenticated using (created_by = auth.uid() or public.is_admin()) with check (created_by = auth.uid() or public.is_admin());

create index if not exists audio_generation_jobs_created_idx on public.audio_generation_jobs(created_by, created_at desc);
