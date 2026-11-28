-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at bigint not null,           -- when the note was last edited (device clock, ms)
  modified_at timestamptz not null default now()  -- when the server last received it (sync cursor)
);
create index if not exists notes_user_modified on public.notes (user_id, modified_at);

alter table public.notes enable row level security;
drop policy if exists "own notes" on public.notes;
create policy "own notes" on public.notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.notes_touch() returns trigger language plpgsql as $$
begin
  new.modified_at := now();
  return new;
end $$;
drop trigger if exists notes_touch on public.notes;
create trigger notes_touch before insert or update on public.notes
  for each row execute function public.notes_touch();
