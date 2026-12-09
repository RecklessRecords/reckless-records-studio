-- Reckless Records Studio: initial Supabase schema
-- Run this file in Supabase SQL Editor. All app data is private to authenticated users.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'besucher' check (role in ('management','admin','technik','redaktion','dj','besucher')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 'besucher')
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid())
$$;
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

create table if not exists public.shows (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  show_date date not null,
  start_time time not null,
  duration_minutes integer not null default 10 check (duration_minutes between 1 and 1440),
  host text,
  show_type text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique,
  category text,
  author text,
  excerpt text,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft','review','published','archived')),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.production_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  is_done boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  channel text,
  scheduled_for date,
  content text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'studio-media',
  object_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  alt_text text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(bucket, object_path)
);

create table if not exists public.studio_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.shows enable row level security;
alter table public.articles enable row level security;
alter table public.production_tasks enable row level security;
alter table public.promotions enable row level security;
alter table public.media_assets enable row level security;
alter table public.studio_settings enable row level security;

drop policy if exists "profiles read authenticated" on public.profiles;
create policy "profiles read authenticated" on public.profiles for select to authenticated using (true);
drop policy if exists "admins manage profiles" on public.profiles;
create policy "admins manage profiles" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- All signed-in team members can read the studio workspace. Management, admins, Technik and Redaktion can manage content.
do $$
declare t text;
begin
  foreach t in array array['shows','articles','production_tasks','promotions','media_assets','studio_settings'] loop
    execute format('drop policy if exists "authenticated read %I" on public.%I', t, t);
    execute format('create policy "authenticated read %I" on public.%I for select to authenticated using (true)', t, t);
  end loop;
end $$;

drop policy if exists "staff manage shows" on public.shows;
create policy "staff manage shows" on public.shows for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "editors manage articles" on public.articles;
create policy "editors manage articles" on public.articles for all to authenticated using (public.can_manage_content()) with check (public.can_manage_content());
drop policy if exists "staff manage tasks" on public.production_tasks;
create policy "staff manage tasks" on public.production_tasks for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "editors manage promotions" on public.promotions;
create policy "editors manage promotions" on public.promotions for all to authenticated using (public.can_manage_content()) with check (public.can_manage_content());
drop policy if exists "staff manage media" on public.media_assets;
create policy "staff manage media" on public.media_assets for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "admins manage settings" on public.studio_settings;
create policy "admins manage settings" on public.studio_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit)
values ('studio-media', 'studio-media', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "team read studio media" on storage.objects;
create policy "team read studio media" on storage.objects for select to authenticated
using (bucket_id = 'studio-media' and public.is_staff());
drop policy if exists "team upload studio media" on storage.objects;
create policy "team upload studio media" on storage.objects for insert to authenticated
with check (bucket_id = 'studio-media' and public.is_staff());
drop policy if exists "team update studio media" on storage.objects;
create policy "team update studio media" on storage.objects for update to authenticated
using (bucket_id = 'studio-media' and public.is_staff()) with check (bucket_id = 'studio-media' and public.is_staff());
drop policy if exists "admins delete studio media" on storage.objects;
create policy "admins delete studio media" on storage.objects for delete to authenticated
using (bucket_id = 'studio-media' and public.is_admin());

-- After the first user has registered, promote that account to Management:
-- update public.profiles set role = 'management' where email = 'YOUR-EMAIL@example.com';
