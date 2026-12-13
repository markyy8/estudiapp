-- Estudiapp: tus asignaturas en tu cuenta, para tenerlas en la web, Android y el escritorio.
-- Idempotente: se puede ejecutar varias veces (en el SQL Editor de Supabase, entera).
--
-- Antes solo se sincronizaba el progreso (user_docs); el banco de preguntas de una asignatura creada con IA o
-- importada desde un .json se quedaba en el IndexedDB del dispositivo. Ahora platform/subjsync.js guarda cada
-- asignatura en public.user_subjects, una fila por asignatura:
--  - bank: el banco tal cual lo guarda la app (nombre, temas, test, flash, escritas, ejercicios, meta), máx. 4 MB.
--  - deleted: al quitar una asignatura en un dispositivo, la fila se queda como marca (sin banco) para que los
--    demás dispositivos también la quiten en vez de volver a subirla.
--  - updated_at: la hora del cambio en el dispositivo que lo hizo; gana el cambio más reciente.
-- Solo para cuentas con correo o Google (no invitados), como mucho 60 asignaturas por persona.
-- Al borrar la cuenta (delete_my_account) las filas se borran con ella (on delete cascade).

create table if not exists public.user_subjects (
  user_id uuid not null references auth.users(id) on delete cascade,
  sid text not null check (sid ~ '^[a-z0-9]{1,16}$'),
  nombre text not null default '' check (char_length(nombre) <= 80),
  bank jsonb check (bank is null or pg_column_size(bank) <= 4194304),
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, sid),
  check (deleted or bank is not null)
);

alter table public.user_subjects enable row level security;
revoke all on public.user_subjects from anon, authenticated;
grant select, insert, update, delete on public.user_subjects to authenticated;

-- solo lo tuyo, y escribir solo con una cuenta de verdad (los invitados tienen is_anonymous en el token)
drop policy if exists "user_subjects_select_own" on public.user_subjects;
create policy "user_subjects_select_own" on public.user_subjects for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_subjects_insert_own" on public.user_subjects;
create policy "user_subjects_insert_own" on public.user_subjects for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true');

drop policy if exists "user_subjects_update_own" on public.user_subjects;
create policy "user_subjects_update_own" on public.user_subjects for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true');

drop policy if exists "user_subjects_delete_own" on public.user_subjects;
create policy "user_subjects_delete_own" on public.user_subjects for delete to authenticated
  using ((select auth.uid()) = user_id);

-- como mucho 60 asignaturas (sin contar las quitadas) por persona
create or replace function public.user_subjects_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.deleted and (
    select count(*) from public.user_subjects s
    where s.user_id = new.user_id and s.sid <> new.sid and not s.deleted
  ) >= 60 then
    raise exception 'too_many_subjects' using errcode = '23514';
  end if;
  if new.deleted then new.bank := null; end if;
  return new;
end;
$$;
drop trigger if exists user_subjects_limit on public.user_subjects;
create trigger user_subjects_limit before insert or update on public.user_subjects
  for each row execute function public.user_subjects_limit();

notify pgrst, 'reload schema';
