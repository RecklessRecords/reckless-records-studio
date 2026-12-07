-- Private Finance module. Run in Supabase SQL Editor.
create table if not exists public.finance_entries (
 id uuid primary key default gen_random_uuid(),
 entry_date date not null default current_date,
 entry_type text not null check (entry_type in ('income','expense')),
 invoice_no text,
 description text not null,
 category text not null,
 partner text,
 amount numeric(12,2) not null check (amount > 0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists finance_entries_date_idx on public.finance_entries(entry_date desc);
alter table public.finance_entries enable row level security;
drop policy if exists "finance owner admin read" on public.finance_entries;
create policy "finance owner admin read" on public.finance_entries for select to authenticated using (public.current_user_role() in ('owner','admin'));
drop policy if exists "finance owner admin insert" on public.finance_entries;
create policy "finance owner admin insert" on public.finance_entries for insert to authenticated with check (public.current_user_role() in ('owner','admin'));
drop policy if exists "finance owner admin update" on public.finance_entries;
create policy "finance owner admin update" on public.finance_entries for update to authenticated using (public.current_user_role() in ('owner','admin')) with check (public.current_user_role() in ('owner','admin'));
drop policy if exists "finance owner admin delete" on public.finance_entries;
create policy "finance owner admin delete" on public.finance_entries for delete to authenticated using (public.current_user_role() in ('owner','admin'));
