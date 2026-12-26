begin;

create table if not exists public.guide_conversations (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  data jsonb not null
);

create index if not exists guide_conversations_user_updated_at_idx
  on public.guide_conversations (user_id, updated_at desc);

alter table public.guide_conversations enable row level security;
revoke all on public.guide_conversations from public, anon;
grant select, insert, update, delete
  on public.guide_conversations to authenticated;

-- Replace only the app's known policies; no conversation rows are modified.
drop policy if exists "Users can read own guide conversations" on public.guide_conversations;
drop policy if exists "Users can insert own guide conversations" on public.guide_conversations;
drop policy if exists "Users can update own guide conversations" on public.guide_conversations;
drop policy if exists "Users can delete own guide conversations" on public.guide_conversations;
drop policy if exists "Users manage their own conversations" on public.guide_conversations;

create policy "Users manage their own conversations"
  on public.guide_conversations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
