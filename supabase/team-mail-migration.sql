-- Reckless Records Studio: secure internal team mail
-- Run once in Supabase Dashboard -> SQL Editor.
create table if not exists public.team_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists team_messages_sender_created_idx
  on public.team_messages (sender_id, created_at desc);
create index if not exists team_messages_recipient_created_idx
  on public.team_messages (recipient_id, created_at desc);

alter table public.team_messages enable row level security;

drop policy if exists "team mail participants read messages" on public.team_messages;
create policy "team mail participants read messages"
  on public.team_messages for select to authenticated
  using (
    sender_id = (select auth.uid())
    or recipient_id = (select auth.uid())
    or recipient_id is null
  );

drop policy if exists "team members send messages" on public.team_messages;
create policy "team members send messages"
  on public.team_messages for insert to authenticated
  with check (sender_id = (select auth.uid()));

-- Read receipts can only be updated through this narrow function. There is no
-- general UPDATE policy, so recipients cannot edit message content or sender.
create or replace function public.mark_team_message_read(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.team_messages
  set read_at = coalesce(read_at, now())
  where id = p_message_id
    and recipient_id = (select auth.uid());
end;
$$;

revoke all on function public.mark_team_message_read(uuid) from public;
grant execute on function public.mark_team_message_read(uuid) to authenticated;

