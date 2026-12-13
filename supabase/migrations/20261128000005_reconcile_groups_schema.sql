-- Estudiapp: alinea el esquema de grupos de la base en producción con 20261127000002_groups_and_chat.sql.
--
-- Por qué: en producción se aplicó antes una versión anterior de los grupos (rama supabase-backend) que creó
-- groups / group_members / group_messages con otras columnas (invite_code en vez de code, sin default de user_id
-- en los mensajes) y otra create_group(text, text, text). Como 20261127000002 usa "create table if not exists",
-- esas tablas no se tocaron y la app falla con "column groups.code does not exist" y create_group ambigua.
--
-- Qué hace (sin borrar datos):
--  · añade groups.code (6 letras) y da uno nuevo a los grupos que ya existían;
--  · user_id de group_messages pasa a tener default auth.uid();
--  · borra las funciones y políticas antiguas que ya no usa la app.
-- En una base creada directamente con 20261127000002 no cambia nada. Idempotente.

-- 1. groups.code
alter table public.groups add column if not exists code text;

do $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  r record; v text; i int;
begin
  for r in select id from public.groups where code is null or code !~ '^[A-HJ-NP-Z2-9]{6}$' loop
    loop
      v := '';
      for i in 1..6 loop
        v := v || substr(abc, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
      end loop;
      exit when not exists (select 1 from public.groups where code = v);
    end loop;
    update public.groups set code = v where id = r.id;
  end loop;
end $$;

alter table public.groups alter column code set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.groups'::regclass and contype = 'u'
                 and conkey = array[(select attnum from pg_attribute where attrelid = 'public.groups'::regclass and attname = 'code')]) then
    alter table public.groups add constraint groups_code_key unique (code);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.groups'::regclass and conname = 'groups_code_check') then
    alter table public.groups add constraint groups_code_check check (code ~ '^[A-HJ-NP-Z2-9]{6}$');
  end if;
end $$;

-- 2. los mensajes se insertan sin user_id desde la app
alter table public.group_messages alter column user_id set default auth.uid();

-- 3. funciones antiguas: create_group(text, text, text) hace ambigua la llamada create_group(p_name)
drop function if exists public.create_group(text, text, text);
drop function if exists public.join_group_by_code(text);
drop function if exists public.regenerate_invite_code(uuid);
drop function if exists public.get_subject_by_share_code(text);

-- 4. políticas antiguas (las tablas ya solo admiten lectura directa; todo lo demás va por funciones)
drop policy if exists "groups_insert_own" on public.groups;
drop policy if exists "groups_update_owner" on public.groups;
drop policy if exists "groups_delete_owner" on public.groups;
drop policy if exists "group_members_insert_self_owner" on public.group_members;
drop policy if exists "group_members_delete_self_or_owner" on public.group_members;
drop policy if exists "group_messages_delete_own_or_owner" on public.group_messages;

-- 5. por si acaso: los permisos que espera 20261127000002
revoke all on public.groups, public.group_members, public.group_bans from anon, authenticated;
revoke all on public.group_messages from anon, authenticated;
grant select on public.groups, public.group_members to authenticated;
grant select, insert, delete on public.group_messages to authenticated;

-- 6. el creador antiguo ya es miembro (role = 'owner'); nada que migrar en group_members.

notify pgrst, 'reload schema';
