-- Estudiapp: reportar contenido y bloquear personas (requisito de Google Play para contenido de usuarios y de IA).
-- Idempotente: se puede ejecutar varias veces. Necesita antes los grupos (20261127000002…) y las asignaturas
-- compartidas (20261128000000_ai_quota_and_shared_subjects.sql y 20261128000010_group_subjects_and_private_board.sql).
--
-- · public.content_reports: lo que la gente reporta (mensajes del chat, personas, asignaturas compartidas,
--   respuestas de la IA y preguntas). Nadie lo lee directamente: se crea con report_content() y solo el
--   propietario de la app (app_metadata.role = 'owner') lo ve y lo resuelve con moderation_reports() /
--   moderation_resolve(), desde Ajustes → Reportes. También se ve en el Table Editor de Supabase.
-- · public.user_blocks: a quién ha bloqueado cada persona. La app oculta sus mensajes y lo que comparte.
-- No toca ninguna tabla ni política que ya exista.

/* ---------- 1. Reportes ---------- */

create table if not exists public.content_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('message', 'user', 'subject', 'ai', 'question')),
  reason text not null check (reason in ('odio', 'acoso', 'sexual', 'violencia', 'spam', 'peligro', 'falso', 'otra')),
  note text check (note is null or char_length(note) <= 500),
  target_user uuid references auth.users(id) on delete set null,
  group_id uuid references public.groups(id) on delete set null,
  ref text check (ref is null or char_length(ref) <= 200),
  excerpt text check (excerpt is null or char_length(excerpt) <= 4000),
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) <= 16384),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  action text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists content_reports_status_idx on public.content_reports (status, created_at desc);
create index if not exists content_reports_reporter_idx on public.content_reports (reporter_id, created_at desc);

alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
-- sin políticas: solo las funciones de abajo (security definer) leen y escriben

create or replace function public.is_app_owner()
returns boolean
language sql stable
set search_path = ''
as $$ select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'owner'; $$;
revoke all on function public.is_app_owner() from public, anon;
grant execute on function public.is_app_owner() to authenticated;

-- Crea un reporte. Devuelve su id. Para mensajes, personas y asignaturas el servidor comprueba que quien reporta
-- está en ese grupo y guarda el texto real (no el que mande la app). Para IA y preguntas guarda el extracto que
-- manda la app (es contenido que solo vive en el dispositivo).
create or replace function public.report_content(
  p_kind text, p_reason text, p_note text default null, p_ref text default null,
  p_group uuid default null, p_user uuid default null, p_excerpt text default null, p_context jsonb default null)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_kind text := lower(coalesce(p_kind, ''));
  v_reason text := lower(coalesce(p_reason, ''));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_ref text := nullif(left(btrim(coalesce(p_ref, '')), 200), '');
  v_group uuid := null;
  v_user uuid := null;
  v_excerpt text := null;
  v_ctx jsonb := case when jsonb_typeof(p_context) = 'object' and pg_column_size(p_context) <= 16384 then p_context else '{}'::jsonb end;
  v_id bigint;
  m public.group_messages;
  v_sid text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_kind not in ('message', 'user', 'subject', 'ai', 'question') then raise exception 'bad_report' using errcode = '22023'; end if;
  if v_reason not in ('odio', 'acoso', 'sexual', 'violencia', 'spam', 'peligro', 'falso', 'otra') then raise exception 'bad_report' using errcode = '22023'; end if;
  -- freno contra abusos: 30 reportes al día por persona
  if (select count(*) from public.content_reports where reporter_id = uid and created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_reports' using errcode = '22023';
  end if;

  if v_kind = 'message' then
    if v_ref is null or v_ref !~ '^[0-9]{1,18}$' then raise exception 'bad_report' using errcode = '22023'; end if;
    select * into m from public.group_messages where id = v_ref::bigint;
    if not found then raise exception 'content_not_found' using errcode = 'P0002'; end if;
    if not public.is_group_member(m.group_id) then raise exception 'not_group_member' using errcode = '42501'; end if;
    v_group := m.group_id; v_user := m.user_id; v_excerpt := m.body;
  elsif v_kind = 'user' then
    if p_user is null or p_user = uid then raise exception 'bad_report' using errcode = '22023'; end if;
    if not exists (select 1 from public.my_group_peers() x where x = p_user) then raise exception 'not_group_member' using errcode = '42501'; end if;
    v_user := p_user;
    if p_group is not null and public.is_group_member(p_group) then v_group := p_group; end if;
    select left(coalesce(b.card ->> 'emoji', '') || ' ' || coalesce(b.card ->> 'nick', ''), 80) into v_excerpt from public.board b where b.user_id = p_user;
  elsif v_kind = 'subject' then
    -- "gs:<sid>" + p_group = asignatura compartida en Grupos (group_subjects)
    -- "ss:<uuid>"          = asignatura creada con IA y compartida (shared_subjects)
    if v_ref like 'gs:%' then
      v_sid := substr(v_ref, 4);
      if p_group is null or not public.is_group_member(p_group) then raise exception 'not_group_member' using errcode = '42501'; end if;
      select s.shared_by, s.name into v_user, v_excerpt from public.group_subjects s where s.group_id = p_group and s.sid = v_sid;
      if not found then raise exception 'content_not_found' using errcode = 'P0002'; end if;
      v_group := p_group;
    elsif v_ref ~ '^ss:[0-9a-fA-F-]{36}$' then
      select s.owner_id, s.nombre, s.group_id into v_user, v_excerpt, v_group from public.shared_subjects s where s.id = substr(v_ref, 4)::uuid;
      if not found then raise exception 'content_not_found' using errcode = 'P0002'; end if;
      if not public.is_group_member(v_group) then raise exception 'not_group_member' using errcode = '42501'; end if;
    else
      raise exception 'bad_report' using errcode = '22023';
    end if;
  else
    -- 'ai' y 'question': el texto viene de la app
    v_excerpt := nullif(left(coalesce(p_excerpt, ''), 4000), '');
    if v_excerpt is null then raise exception 'bad_report' using errcode = '22023'; end if;
  end if;

  -- el mismo reporte dos veces (doble toque, reintento) no se duplica
  select r.id into v_id from public.content_reports r
  where r.reporter_id = uid and r.kind = v_kind and r.status = 'open'
    and r.ref is not distinct from v_ref and r.target_user is not distinct from v_user
    and (v_kind not in ('ai', 'question') or r.excerpt = v_excerpt)
  limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.content_reports (reporter_id, kind, reason, note, target_user, group_id, ref, excerpt, context)
  values (uid, v_kind, v_reason, v_note, v_user, v_group, v_ref, v_excerpt, v_ctx)
  returning id into v_id;
  return v_id;
end;
$$;

-- Lista de reportes para el propietario (Ajustes → Reportes). p_status: 'open' (por defecto) o 'all'.
create or replace function public.moderation_reports(p_status text default 'open')
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_app_owner() then raise exception 'not_app_owner' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select r.id, r.kind, r.reason, r.note, r.ref, r.excerpt, r.context, r.status, r.action, r.created_at, r.resolved_at,
             r.reporter_id, r.target_user, r.group_id,
             (select g.name from public.groups g where g.id = r.group_id) as group_name,
             (select coalesce(b.card ->> 'nick', '') from public.board b where b.user_id = r.reporter_id) as reporter_nick,
             (select coalesce(b.card ->> 'nick', '') from public.board b where b.user_id = r.target_user) as target_nick,
             (select count(*) from public.content_reports o where o.target_user = r.target_user and r.target_user is not null) as target_reports
      from public.content_reports r
      where coalesce(p_status, 'open') = 'all' or r.status = 'open'
      order by r.created_at desc
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Resolver un reporte (solo el propietario).
--   'dismiss': no pasa nada, se archiva.
--   'delete':  borra el contenido reportado (mensaje o asignatura compartida) y lo archiva como resuelto.
--   'reopen':  vuelve a dejarlo pendiente.
create or replace function public.moderation_resolve(p_id bigint, p_action text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.content_reports;
begin
  if not public.is_app_owner() then raise exception 'not_app_owner' using errcode = '42501'; end if;
  select * into r from public.content_reports where id = p_id for update;
  if not found then raise exception 'content_not_found' using errcode = 'P0002'; end if;
  if p_action = 'dismiss' then
    update public.content_reports set status = 'dismissed', action = 'dismissed', resolved_at = now() where id = p_id;
  elsif p_action = 'reopen' then
    update public.content_reports set status = 'open', action = null, resolved_at = null where id = p_id;
  elsif p_action = 'delete' then
    if r.kind = 'message' and r.ref ~ '^[0-9]{1,18}$' then
      delete from public.group_messages where id = r.ref::bigint;
    elsif r.kind = 'subject' and r.ref like 'gs:%' then
      delete from public.group_subjects where group_id = r.group_id and sid = substr(r.ref, 4);
    elsif r.kind = 'subject' and r.ref ~ '^ss:[0-9a-fA-F-]{36}$' then
      delete from public.shared_subjects where id = substr(r.ref, 4)::uuid;
    else
      raise exception 'nothing_to_delete' using errcode = '22023';
    end if;
    -- el resto de reportes abiertos sobre lo mismo también quedan resueltos
    update public.content_reports set status = 'resolved', action = 'deleted', resolved_at = now()
    where id = p_id or (status = 'open' and kind = r.kind and ref = r.ref and group_id is not distinct from r.group_id);
  else
    raise exception 'bad_action' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.report_content(text, text, text, text, uuid, uuid, text, jsonb),
  public.moderation_reports(text), public.moderation_resolve(bigint, text) from public, anon;
grant execute on function public.report_content(text, text, text, text, uuid, uuid, text, jsonb),
  public.moderation_reports(text), public.moderation_resolve(bigint, text) to authenticated;

/* ---------- 2. Bloquear personas ---------- */
-- Cada persona ve y cambia solo su propia lista. La app oculta los mensajes, avisos y asignaturas compartidas
-- de quien has bloqueado. La otra persona no recibe ningún aviso.

create table if not exists public.user_blocks (
  blocker_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  nick text check (nick is null or char_length(nick) <= 40),
  emoji text check (emoji is null or char_length(emoji) <= 8),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;

drop policy if exists "user_blocks_select_own" on public.user_blocks;
create policy "user_blocks_select_own" on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

drop policy if exists "user_blocks_insert_own" on public.user_blocks;
create policy "user_blocks_insert_own" on public.user_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));

drop policy if exists "user_blocks_delete_own" on public.user_blocks;
create policy "user_blocks_delete_own" on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

notify pgrst, 'reload schema';
