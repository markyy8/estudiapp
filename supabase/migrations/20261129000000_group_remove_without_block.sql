-- Quitar a alguien de un grupo ya no le impide volver: puede entrar otra vez con el código.
-- Bloquear es aparte (p_block = true): entonces no puede volver hasta que el creador le desbloquee.
-- Antes "Quitar" siempre bloqueaba sin avisar, así que se vacían los bloqueos que dejó.

alter table public.group_bans add column if not exists nick text;
alter table public.group_bans add column if not exists emoji text;
alter table public.group_bans add column if not exists created_at timestamptz not null default now();

delete from public.group_bans;

drop function if exists public.remove_group_member(uuid, uuid);

create or replace function public.remove_group_member(p_group uuid, p_user uuid, p_block boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c jsonb;
begin
  if not exists (select 1 from public.groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'not_group_owner' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'cannot_remove_self' using errcode = '22023'; end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  if coalesce(p_block, false) then
    -- se guarda el apodo de ese momento: sin ser miembro, su tarjeta de la clasificación ya no se ve
    select card into c from public.board where user_id = p_user;
    insert into public.group_bans (group_id, user_id, nick, emoji)
    values (p_group, p_user, left(c ->> 'nick', 40), left(c ->> 'emoji', 8))
    on conflict (group_id, user_id) do nothing;
  end if;
end;
$$;

create or replace function public.unblock_group_member(p_group uuid, p_user uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'not_group_owner' using errcode = '42501';
  end if;
  delete from public.group_bans where group_id = p_group and user_id = p_user;
end;
$$;

create or replace function public.group_blocks(p_group uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.groups where id = p_group and owner_id = auth.uid()) then
    raise exception 'not_group_owner' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'nick', b.nick, 'emoji', b.emoji, 'at', b.created_at) order by b.created_at desc)
    from public.group_bans b where b.group_id = p_group
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.remove_group_member(uuid, uuid, boolean), public.unblock_group_member(uuid, uuid),
  public.group_blocks(uuid) from public, anon;
grant execute on function public.remove_group_member(uuid, uuid, boolean), public.unblock_group_member(uuid, uuid),
  public.group_blocks(uuid) to authenticated;
