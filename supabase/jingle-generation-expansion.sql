-- Reckless Records Studio: additional metadata for AI jingle production
-- Run after studio-cloud-expansion.sql.
alter table public.audio_generation_jobs
  add column if not exists structure text,
  add column if not exists voice_profile text,
  add column if not exists vocal boolean not null default true;

create index if not exists audio_generation_jobs_status_created_idx
  on public.audio_generation_jobs(status, created_at desc);
