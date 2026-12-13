-- Estudiapp: IA del servidor (cupo diario por persona) y asignaturas compartidas con los grupos.
-- Se puede ejecutar varias veces sin error (idempotente). Necesita antes 20261127000002_groups_and_chat.sql.

/* ---------- cupo de la IA del servidor (función ai) ---------- */
-- Una fila por persona, día y tipo de uso ("create": crear una asignatura; "assist": corregir, explicar…).
-- Solo la toca la función ai con la clave de servicio; cada persona puede leer sus propias filas.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default ((now() at time zone 'Europe/Madrid')::date),
  kind text not null check (kind in ('create', 'assist')),
  n int not null default 0,
  primary key (user_id, day, kind)
);
create index if not exists ai_usage_day_idx on public.ai_usage (day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
drop policy if exists "ai_usage_select_own" on public.ai_usage;
create policy "ai_usage_select_own" on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));

-- Reserva un uso si queda cupo. Devuelve cuántos le quedan hoy a esa persona para ese tipo
-- (>= 0), -1 si ya no le quedan, o -2 si se ha llegado al tope global del día.
-- p_take = false solo consulta, sin gastar.
create or replace function public.ai_take(p_user uuid, p_kind text, p_limit int, p_global int, p_take boolean default true)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Madrid')::date;
  used int;
  total int;
begin
  -- serializa por persona para que dos peticiones a la vez no se salten el límite
  perform pg_advisory_xact_lock(hashtext('ai_take:' || p_user::text));
  select coalesce(n, 0) into used from public.ai_usage where user_id = p_user and day = d and kind = p_kind;
  used := coalesce(used, 0);
  if used >= p_limit then return -1; end if;
  if p_take then
    select coalesce(sum(n), 0) into total from public.ai_usage where day = d;
    if total >= p_global then return -2; end if;
    insert into public.ai_usage (user_id, day, kind, n) values (p_user, d, p_kind, 1)
      on conflict (user_id, day, kind) do update set n = public.ai_usage.n + 1;
    used := used + 1;
  end if;
  return p_limit - used;
end;
$$;
revoke all on function public.ai_take(uuid, text, int, int, boolean) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, text, int, int, boolean) to service_role;

-- Devuelve un uso que no llegó a servirse (la IA falló), para no gastar cupo en errores.
create or replace function public.ai_refund(p_user uuid, p_kind text)
returns void
language sql security definer
set search_path = ''
as $$
  update public.ai_usage set n = greatest(0, n - 1)
  where user_id = p_user and day = (now() at time zone 'Europe/Madrid')::date and kind = p_kind;
$$;
revoke all on function public.ai_refund(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_refund(uuid, text) to service_role;

/* ---------- asignaturas compartidas con un grupo ---------- */
-- Cuando alguien crea una asignatura desde sus apuntes, el banco generado (temas, test, flashcards…)
-- se guarda aquí para cada grupo suyo, y el resto del grupo la añade sin volver a generar nada.
create table if not exists public.shared_subjects (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  corto text not null default '' check (char_length(corto) <= 8),
  temas int not null default 0,
  preguntas int not null default 0,
  bank jsonb not null check (octet_length(bank::text) < 4000000),
  created_at timestamptz not null default now()
);
create index if not exists shared_subjects_group_idx on public.shared_subjects (group_id, created_at desc);
alter table public.shared_subjects enable row level security;
revoke all on public.shared_subjects from anon, authenticated;
grant select, insert, delete on public.shared_subjects to authenticated;

-- cuántas hay ya en un grupo (security definer: contar dentro de la propia política daría recursión)
create or replace function public.shared_subjects_count(gid uuid)
returns int
language sql stable security definer
set search_path = ''
as $$ select count(*)::int from public.shared_subjects where group_id = gid; $$;
revoke all on function public.shared_subjects_count(uuid) from public, anon;
grant execute on function public.shared_subjects_count(uuid) to authenticated;

drop policy if exists "shared_subjects_select_member" on public.shared_subjects;
create policy "shared_subjects_select_member" on public.shared_subjects for select to authenticated
  using ((select public.is_group_member(group_id)));

drop policy if exists "shared_subjects_insert_member" on public.shared_subjects;
create policy "shared_subjects_insert_member" on public.shared_subjects for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_group_member(group_id))
    and public.shared_subjects_count(group_id) < 100);

-- borra quien la compartió o el creador del grupo
drop policy if exists "shared_subjects_delete" on public.shared_subjects;
create policy "shared_subjects_delete" on public.shared_subjects for delete to authenticated
  using (owner_id = (select auth.uid())
    or exists (select 1 from public.groups g where g.id = group_id and g.owner_id = (select auth.uid())));
