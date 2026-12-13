-- Estudiapp: borrar la cuenta de verdad (Ajustes → Cuenta y sincronización → Eliminar cuenta, y la página /borrar-cuenta).
-- Google Play exige que se pueda borrar la cuenta y sus datos desde la app y desde una web.
--
-- public.delete_my_account() borra a quien la llama:
--  1. Los grupos que creó pasan al miembro más antiguo; si estaba solo, el grupo se borra.
--  2. Cualquier tabla de public que apunte a auth.users SIN "on delete cascade" (por ejemplo, restos de una
--     versión anterior del esquema) se limpia antes: la columna se pone a null si se puede; si no, se borra la fila.
--  3. Se borra su fila de auth.users. Todo lo que cuelga de ella con "on delete cascade" se va con ella:
--     board (tarjeta de la clasificación), user_docs (progreso en la nube), group_members, group_bans,
--     group_messages (chat), group_subjects y shared_subjects (asignaturas que compartió), push_tokens,
--     push_broadcasts, ai_usage, y en auth sus sesiones, identidades (Google) y tokens.
-- Todo va en una transacción: si algo falla, no se borra nada y la app enseña el error.
--
-- No toca datos de nadie más (salvo el cambio de creador de sus grupos). Idempotente.

create or replace function public.delete_my_account()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  g record;
  fk record;
  heir uuid;
  has_joined boolean;
  has_role boolean;
  moved int := 0;
  dropped int := 0;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  /* 1. grupos que creó */
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'group_members' and column_name = 'joined_at') into has_joined;
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'group_members' and column_name = 'role') into has_role;
  for g in select id from public.groups where owner_id = uid for update loop
    heir := null;
    execute format(
      'select m.user_id from public.group_members m where m.group_id = $1 and m.user_id <> $2 order by %s m.user_id limit 1',
      case when has_joined then 'm.joined_at,' else '' end)
      into heir using g.id, uid;
    if heir is null then
      delete from public.groups where id = g.id;
      dropped := dropped + 1;
    else
      update public.groups set owner_id = heir where id = g.id;
      if has_role then
        execute 'update public.group_members set role = ''owner'' where group_id = $1 and user_id = $2' using g.id, heir;
      end if;
      -- un bloqueo del nuevo creador en su propio grupo no tiene sentido
      delete from public.group_bans where group_id = g.id and user_id = heir;
      moved := moved + 1;
    end if;
  end loop;

  /* 2. referencias a auth.users sin cascada (si las hay, impedirían el paso 3) */
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col, a.attnotnull as notnull
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
      and c.connamespace = 'public'::regnamespace
      and array_length(c.conkey, 1) = 1
      and c.confdeltype not in ('c', 'n', 'd')   -- cascade / set null / set default ya se resuelven solos
  loop
    if fk.notnull then
      execute format('delete from %s where %I = $1', fk.tbl, fk.col) using uid;
    else
      execute format('update %s set %I = null where %I = $1', fk.tbl, fk.col, fk.col) using uid;
    end if;
  end loop;

  /* 3. la cuenta */
  delete from auth.users where id = uid;
  if not found then raise exception 'account_not_found' using errcode = 'P0002'; end if;

  return jsonb_build_object('deleted', true, 'groups_transferred', moved, 'groups_deleted', dropped);
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

notify pgrst, 'reload schema';
