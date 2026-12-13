-- Estudiapp: asignaturas compartidas en grupos + clasificación visible solo para tus grupos.
-- Idempotente: se puede ejecutar varias veces.

/* ---------- 1. La tarjeta de la clasificación solo la ven tus compañeros de grupo ---------- */

-- Personas con las que compartes al menos un grupo (tú incluido). security definer para no
-- chocar con la RLS de group_members; se evalúa una vez por consulta (initplan).
create or replace function public.my_group_peers()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid())
  union
  select b.user_id
  from public.group_members a
  join public.group_members b on b.group_id = a.group_id
  where a.user_id = (select auth.uid());
$$;
revoke all on function public.my_group_peers() from public, anon;
grant execute on function public.my_group_peers() to authenticated;

revoke select on public.board from anon;
drop policy if exists "board_select" on public.board;
drop policy if exists "board_select_peers" on public.board;
create policy "board_select_peers" on public.board for select to authenticated
  using (
    user_id = any (array(select public.my_group_peers()))
    or (select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')) = 'owner'
  );

/* ---------- 2. Asignaturas compartidas en un grupo ---------- */

create table if not exists public.group_subjects (
  group_id uuid not null references public.groups(id) on delete cascade,
  sid text not null check (sid ~ '^[a-z0-9]{1,16}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  short text not null check (char_length(btrim(short)) between 1 and 8),
  color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  counts jsonb not null default '{}'::jsonb,
  bank jsonb not null check (pg_column_size(bank) <= 4194304),
  shared_by uuid not null references auth.users(id) on delete cascade,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (group_id, sid)
);
create index if not exists group_subjects_shared_by_idx on public.group_subjects (shared_by);

alter table public.group_subjects enable row level security;
revoke all on public.group_subjects from anon, authenticated;
grant select on public.group_subjects to authenticated;

drop policy if exists "group_subjects_select_member" on public.group_subjects;
create policy "group_subjects_select_member" on public.group_subjects for select to authenticated
  using ((select public.is_group_member(group_id)));

-- Compartir (o publicar una versión nueva de) una asignatura en un grupo.
-- p_bank es el banco tal cual lo guarda la app (nombre, corto, temas, test, flash, escritas, ejercicios, meta).
create or replace function public.share_group_subject(p_group uuid, p_bank jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_sid text := lower(coalesce(p_bank ->> 'id', ''));
  v_name text := left(btrim(coalesce(p_bank ->> 'nombre', '')), 80);
  v_short text := left(btrim(coalesce(nullif(p_bank ->> 'corto', ''), v_sid)), 8);
  v_color text := p_bank -> 'meta' ->> 'color';
  v_counts jsonb;
  cur public.group_subjects;
  n_temas int;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not public.is_group_member(p_group) then raise exception 'not_group_member' using errcode = '42501'; end if;
  if jsonb_typeof(p_bank) <> 'object' or v_sid !~ '^[a-z0-9]{1,16}$' or v_name = '' then
    raise exception 'bad_bank' using errcode = '22023';
  end if;
  if pg_column_size(p_bank) > 4194304 then raise exception 'bank_too_big' using errcode = '22023'; end if;
  if v_color is not null and v_color !~ '^#[0-9a-fA-F]{6}$' then v_color := null; end if;
  select jsonb_object_agg(k, case when jsonb_typeof(p_bank -> k) = 'array' then jsonb_array_length(p_bank -> k) else 0 end)
    into v_counts from unnest(array['temas', 'test', 'flash', 'escritas', 'ejercicios']) k;
  n_temas := (v_counts ->> 'temas')::int;
  if n_temas = 0 then raise exception 'bad_bank' using errcode = '22023'; end if;

  select * into cur from public.group_subjects where group_id = p_group and sid = v_sid for update;
  if found then
    if cur.shared_by <> uid then raise exception 'subject_taken' using errcode = '23505'; end if;
    update public.group_subjects
      set name = v_name, short = v_short, color = v_color, counts = v_counts, bank = p_bank,
          version = cur.version + 1, updated_at = now()
      where group_id = p_group and sid = v_sid
      returning * into cur;
  else
    if (select count(*) from public.group_subjects where group_id = p_group) >= 40 then
      raise exception 'too_many_subjects' using errcode = '22023';
    end if;
    insert into public.group_subjects (group_id, sid, name, short, color, counts, bank, shared_by)
      values (p_group, v_sid, v_name, v_short, v_color, v_counts, p_bank, uid)
      returning * into cur;
  end if;
  return jsonb_build_object('group_id', cur.group_id, 'sid', cur.sid, 'name', cur.name, 'short', cur.short,
    'color', cur.color, 'counts', cur.counts, 'shared_by', cur.shared_by, 'version', cur.version, 'updated_at', cur.updated_at);
end;
$$;

-- Dejar de compartir: quien la compartió o el creador del grupo.
create or replace function public.unshare_group_subject(p_group uuid, p_sid text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.group_subjects s
  where s.group_id = p_group and s.sid = p_sid
    and (s.shared_by = auth.uid()
         or exists (select 1 from public.groups g where g.id = p_group and g.owner_id = auth.uid()));
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
end;
$$;

revoke all on function public.share_group_subject(uuid, jsonb), public.unshare_group_subject(uuid, text) from public, anon;
grant execute on function public.share_group_subject(uuid, jsonb), public.unshare_group_subject(uuid, text) to authenticated;
