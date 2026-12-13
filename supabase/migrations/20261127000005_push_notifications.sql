-- Estudiapp: push notification device tokens (FCM) + owner broadcast log

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'web')),
  token text not null unique,
  app_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);
create index if not exists push_tokens_platform_idx on public.push_tokens (platform);

alter table public.push_tokens enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;
grant all on public.push_tokens to service_role;

create policy "push_tokens_select_own"
  on public.push_tokens for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "push_tokens_insert_own"
  on public.push_tokens for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "push_tokens_update_own"
  on public.push_tokens for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "push_tokens_delete_own"
  on public.push_tokens for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Broadcast audit log (owner-only read; written by send-push Edge Function via service_role)
create table if not exists public.push_broadcasts (
  id uuid primary key default gen_random_uuid(),
  sent_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  route text,
  sent_count int not null default 0,
  failed_count int not null default 0,
  pruned_count int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.push_broadcasts enable row level security;

grant select on public.push_broadcasts to authenticated;
grant all on public.push_broadcasts to service_role;

create policy "push_broadcasts_owner_select"
  on public.push_broadcasts for select
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'owner');
