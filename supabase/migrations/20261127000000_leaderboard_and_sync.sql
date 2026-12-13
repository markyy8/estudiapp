-- Estudiapp: leaderboard (board) + cloud progress sync (user_docs)

create table if not exists public.board (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card jsonb not null default '{}'::jsonb check (pg_column_size(card) <= 32768),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_docs (
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_id text not null check (length(doc_id) between 1 and 64),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) <= 524288),
  updated_at timestamptz not null default now(),
  primary key (user_id, doc_id)
);

alter table public.board enable row level security;
alter table public.user_docs enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.board to anon, authenticated;
grant insert, update, delete on public.board to authenticated;
grant select, insert, update, delete on public.user_docs to authenticated;

create policy "board_select"
  on public.board for select
  to anon, authenticated
  using (true);

create policy "board_insert_own"
  on public.board for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "board_update_own"
  on public.board for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "board_delete_own_or_owner"
  on public.board for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')) = 'owner'
  );

create policy "user_docs_select_own"
  on public.user_docs for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_docs_insert_own"
  on public.user_docs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_docs_update_own"
  on public.user_docs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_docs_delete_own"
  on public.user_docs for delete
  to authenticated
  using ((select auth.uid()) = user_id);
