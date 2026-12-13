-- Estudiapp: grupos con código de invitación, miembros y chat en tiempo real.
-- Solo los miembros ven un grupo, su lista de miembros y sus mensajes.
-- Se puede ejecutar varias veces sin error (idempotente).
-- Todo cambio de grupos y miembros pasa por funciones (RPC); las tablas solo admiten lectura
-- directa, salvo enviar y borrar tus propios mensajes.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);

-- quien el creador quita del grupo no puede volver a entrar con el código
create table if not exists public.group_bans (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (group_id, user_id)
);

create table if not exists public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists group_messages_group_idx on public.group_messages (group_id, id desc);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_bans enable row level security;
alter table public.group_messages enable row level security;

-- ¿Es el usuario actual miembro del grupo? (security definer: evita recursión de RLS)
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.user_id = (select auth.uid())
  );
$$;

revoke all on public.groups, public.group_members, public.group_bans, public.group_messages from anon, authenticated;
grant select on public.groups, public.group_members to authenticated;
grant select, insert, delete on public.group_messages to authenticated;
revoke all on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

drop policy if exists "groups_select_member" on public.groups;
create policy "groups_select_member" on public.groups for select to authenticated
  using ((select public.is_group_member(id)));

drop policy if exists "group_members_select_member" on public.group_members;
create policy "group_members_select_member" on public.group_members for select to authenticated
  using ((select public.is_group_member(group_id)));

drop policy if exists "group_messages_select_member" on public.group_messages;
create policy "group_messages_select_member" on public.group_messages for select to authenticated
  using ((select public.is_group_member(group_id)));

drop policy if exists "group_messages_insert_member" on public.group_messages;
create policy "group_messages_insert_member" on public.group_messages for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_group_member(group_id)));

drop policy if exists "group_messages_delete_own" on public.group_messages;
create policy "group_messages_delete_own" on public.group_messages for delete to authenticated
  using (user_id = (select auth.uid()));

-- group_bans: sin políticas, solo la tocan las funciones de abajo.

/* ---------- funciones ---------- */

create or replace function public.create_group(p_name text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_name text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 30);
  v_code text;
  v_id uuid;
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_name = '' then raise exception 'name_required' using errcode = '22023'; end if;
  if (select count(*) from public.group_members where user_id = uid) >= 12 then
    raise exception 'too_many_groups' using errcode = '22023';
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(abc, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.groups where code = v_code);
  end loop;
  insert into public.groups (name, code, owner_id) values (v_name, v_code, uid) returning id into v_id;
  insert into public.group_members (group_id, user_id) values (v_id, uid);
  return jsonb_build_object('id', v_id, 'name', v_name, 'code', v_code, 'owner_id', uid);
end;
$$;

create or replace function public.join_group(p_code text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  g public.groups;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into g from public.groups where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.group_bans where group_id = g.id and user_id = uid) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if not exists (select 1 from public.group_members where group_id = g.id and user_id = uid) then
    if (select count(*) from public.group_members where user_id = uid) >= 12 then
      raise exception 'too_many_groups' using errcode = '22023';
    end if;
    if (select count(*) from public.group_members where group_id = g.id) >= 60 then
      raise exception 'group_full' using errcode = '22023';
    end if;
    insert into public.group_members (group_id, user_id) values (g.id, uid);
  end if;
  return jsonb_build_object('id', g.id, 'name', g.name, 'code', g.code, 'owner_id', g.owner_id);
end;
$$;

create or replace function public.leave_group(p_group uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'owner_cannot_leave' using errcode = '22023';
  end if;
  delete from public.group_members where group_id = p_group and user_id = auth.uid();
end;
$$;

create or replace function public.remove_group_member(p_group uuid, p_user uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'not_group_owner' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'cannot_remove_self' using errcode = '22023'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  insert into public.group_bans (group_id, user_id) values (p_group, p_user) on conflict do nothing;
end;
$$;

create or replace function public.delete_group(p_group uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.groups where id = p_group and owner_id = auth.uid();
  if not found then raise exception 'not_group_owner' using errcode = '42501'; end if;
end;
$$;

revoke all on function public.create_group(text), public.join_group(text), public.leave_group(uuid),
  public.remove_group_member(uuid, uuid), public.delete_group(uuid) from public, anon;
grant execute on function public.create_group(text), public.join_group(text), public.leave_group(uuid),
  public.remove_group_member(uuid, uuid), public.delete_group(uuid) to authenticated;

-- Chat en tiempo real: los INSERT de group_messages se emiten por Supabase Realtime
-- (respetando las políticas de lectura de arriba).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_messages'
  ) then
    alter publication supabase_realtime add table public.group_messages;
  end if;
end $$;
