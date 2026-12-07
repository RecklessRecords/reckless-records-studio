-- Native Admin Center records foundation for Reckless Records Studio
-- Run after the initial schema.sql in Supabase SQL Editor.
create table if not exists public.admin_records (
  id uuid primary key default gen_random_uuid(),
  module_key text not null,
  title text not null,
  status text not null default 'active',
  details jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_records_module_updated_idx on public.admin_records(module_key, updated_at desc);
alter table public.admin_records enable row level security;
drop policy if exists "admins read admin records" on public.admin_records;
create policy "admins read admin records" on public.admin_records for select to authenticated using (public.is_admin());
drop policy if exists "admins insert admin records" on public.admin_records;
create policy "admins insert admin records" on public.admin_records for insert to authenticated with check (public.is_admin());
drop policy if exists "admins update admin records" on public.admin_records;
create policy "admins update admin records" on public.admin_records for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete admin records" on public.admin_records;
create policy "admins delete admin records" on public.admin_records for delete to authenticated using (public.is_admin());
