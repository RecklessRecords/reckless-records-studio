-- Reckless Records Studio: shared audio library and playout history
-- Run once in Supabase SQL Editor after schema.sql.
create table if not exists public.music_tracks (
 id uuid primary key default gen_random_uuid(),
 title text not null,
 artist text not null,
 genre text,
 playlist text,
 rotation text not null default 'A' check (rotation in ('A','B','C','power','recurrent','library')),
 file_name text not null,
 mime_type text not null default 'audio/mpeg',
 size_bytes bigint not null default 0,
 object_path text not null unique,
 is_active boolean not null default true,
 uploaded_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.play_events (
 id uuid primary key default gen_random_uuid(),
 track_id uuid references public.music_tracks(id) on delete set null,
 title text not null,
 artist text not null,
 played_at timestamptz not null default now(),
 source text not null default 'Studio Playout',
 played_by uuid default auth.uid() references auth.users(id) on delete set null
);
create index if not exists music_tracks_active_idx on public.music_tracks(is_active, created_at desc);
create index if not exists play_events_played_at_idx on public.play_events(played_at desc);
alter table public.music_tracks enable row level security;
alter table public.play_events enable row level security;
drop policy if exists "staff read music tracks" on public.music_tracks;
create policy "staff read music tracks" on public.music_tracks for select to authenticated using (public.is_staff());
drop policy if exists "staff add music tracks" on public.music_tracks;
create policy "staff add music tracks" on public.music_tracks for insert to authenticated with check (public.is_staff() and uploaded_by=auth.uid());
drop policy if exists "staff update own music tracks or admins" on public.music_tracks;
create policy "staff update own music tracks or admins" on public.music_tracks for update to authenticated using (uploaded_by=auth.uid() or public.is_admin()) with check (uploaded_by=auth.uid() or public.is_admin());
drop policy if exists "staff delete own music tracks or admins" on public.music_tracks;
create policy "staff delete own music tracks or admins" on public.music_tracks for delete to authenticated using (uploaded_by=auth.uid() or public.is_admin());
drop policy if exists "staff read play events" on public.play_events;
create policy "staff read play events" on public.play_events for select to authenticated using (public.is_staff());
drop policy if exists "staff insert play events" on public.play_events;
create policy "staff insert play events" on public.play_events for insert to authenticated with check (public.is_staff() and played_by=auth.uid());
insert into storage.buckets(id,name,public,file_size_limit)
values ('rr-audio','rr-audio',false,104857600)
on conflict(id) do update set file_size_limit=excluded.file_size_limit,public=false;
drop policy if exists "staff read rr audio" on storage.objects;
create policy "staff read rr audio" on storage.objects for select to authenticated using(bucket_id='rr-audio' and public.is_staff());
drop policy if exists "staff upload rr audio" on storage.objects;
create policy "staff upload rr audio" on storage.objects for insert to authenticated with check(bucket_id='rr-audio' and public.is_staff() and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "staff delete rr audio" on storage.objects;
create policy "staff delete rr audio" on storage.objects for delete to authenticated using(bucket_id='rr-audio' and (public.is_admin() or (storage.foldername(name))[1]=auth.uid()::text));
