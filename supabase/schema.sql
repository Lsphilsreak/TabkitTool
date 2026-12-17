-- TabkitTool: synced, end-to-end encrypted history.
-- Run once in your Supabase project: SQL Editor -> New query -> paste -> Run.
--
-- The server only stores ciphertext. Each user's passphrase turns into an AES-256-GCM key inside
-- their browser; neither the passphrase nor the key is ever sent here.

-- One row per user: the salt and a "check" value to recognise the right passphrase, plus settings.
create table if not exists public.history_vaults (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  salt       text not null,
  iterations integer not null check (iterations >= 100000),
  check_iv   text not null,
  check_ct   text not null,
  settings   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Encrypted history entries. `iv` and `ct` are Base64; the tool name, text and device are inside `ct`.
create table if not exists public.history_entries (
  id         uuid primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  iv         text not null check (length(iv) between 12 and 32),
  ct         text not null check (length(ct) <= 400000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists history_entries_user_updated on public.history_entries (user_id, updated_at desc);

-- Row Level Security: every signed-in user sees and changes only their own rows.
alter table public.history_vaults  enable row level security;
alter table public.history_entries enable row level security;

drop policy if exists "own vault" on public.history_vaults;
create policy "own vault" on public.history_vaults
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own entries" on public.history_entries;
create policy "own entries" on public.history_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Nobody signed out can read anything.
revoke all on public.history_vaults, public.history_entries from anon;
grant select, insert, update, delete on public.history_vaults, public.history_entries to authenticated;
