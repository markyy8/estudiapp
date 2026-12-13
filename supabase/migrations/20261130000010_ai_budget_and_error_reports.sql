-- Estudiapp: tope de gasto de la IA del servidor y registro anónimo de errores de la app.
-- Se puede ejecutar varias veces sin error (idempotente). Necesita antes 20261128000000_ai_quota_and_shared_subjects.sql.
-- Orden al desplegar: primero este SQL, después la función ai nueva. La función antigua sigue funcionando con él.

/* ---------- gasto de la IA del servidor ---------- */
-- Una fila por día (hora de Madrid) con los tokens que ha facturado Gemini y su coste estimado en micro-dólares.
-- Solo la toca la función ai con la clave de servicio. Nadie más puede leerla.
create table if not exists public.ai_spend (
  day date primary key,
  calls int not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  micro_usd bigint not null default 0
);
alter table public.ai_spend enable row level security;
revoke all on public.ai_spend from anon, authenticated;

-- Suma lo que ha costado una llamada (tokens de entrada, de salida incluidos los de "pensar", y coste).
create or replace function public.ai_spend_add(p_in bigint, p_out bigint, p_micro_usd bigint)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.ai_spend (day, calls, tokens_in, tokens_out, micro_usd)
  values ((now() at time zone 'Europe/Madrid')::date, 1, greatest(0, p_in), greatest(0, p_out), greatest(0, p_micro_usd))
  on conflict (day) do update set
    calls = public.ai_spend.calls + 1,
    tokens_in = public.ai_spend.tokens_in + greatest(0, p_in),
    tokens_out = public.ai_spend.tokens_out + greatest(0, p_out),
    micro_usd = public.ai_spend.micro_usd + greatest(0, p_micro_usd);
$$;
revoke all on function public.ai_spend_add(bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_spend_add(bigint, bigint, bigint) to service_role;

-- Gasto de hoy y del mes en curso, en micro-dólares: { day, month }.
create or replace function public.ai_spend_now()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'day', coalesce(sum(micro_usd) filter (where day = (now() at time zone 'Europe/Madrid')::date), 0),
    'month', coalesce(sum(micro_usd), 0))
  from public.ai_spend
  where day >= date_trunc('month', (now() at time zone 'Europe/Madrid'))::date;
$$;
revoke all on function public.ai_spend_now() from public, anon, authenticated;
grant execute on function public.ai_spend_now() to service_role;

/* ---------- límite por minuto de la IA del servidor ---------- */
-- Ventana fija de un minuto por persona, para frenar ráfagas (un script, un bucle) aunque quede cupo diario.
create table if not exists public.ai_burst (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null default now(),
  n int not null default 0
);
alter table public.ai_burst enable row level security;
revoke all on public.ai_burst from anon, authenticated;

-- true si la persona puede hacer otra llamada este minuto (y la cuenta), false si ya ha llegado a p_max.
create or replace function public.ai_burst_take(p_user uuid, p_max int)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.ai_burst%rowtype;
begin
  insert into public.ai_burst (user_id, window_start, n) values (p_user, now(), 0)
    on conflict (user_id) do nothing;
  select * into r from public.ai_burst where user_id = p_user for update;
  if r.window_start < now() - interval '1 minute' then
    update public.ai_burst set window_start = now(), n = 1 where user_id = p_user;
    return true;
  end if;
  if r.n >= p_max then return false; end if;
  update public.ai_burst set n = n + 1 where user_id = p_user;
  return true;
end;
$$;
revoke all on function public.ai_burst_take(uuid, int) from public, anon, authenticated;
grant execute on function public.ai_burst_take(uuid, int) to service_role;

/* ---------- errores de la app (platform/errors.js) ---------- */
-- Sin datos personales: ni usuario, ni IP, ni correo. El móvil manda el mensaje del error ya limpio
-- (sin enlaces con tokens, correos ni números largos), el archivo y la línea, la versión y el tipo de app.
-- Los errores iguales del mismo día se agrupan en una fila con un contador. Se borran a los 30 días.
create table if not exists public.client_errors (
  day date not null default ((now() at time zone 'Europe/Madrid')::date),
  fp text not null check (char_length(fp) between 1 and 64),
  message text not null check (char_length(message) <= 500),
  source text not null default '' check (char_length(source) <= 200),
  stack text not null default '' check (char_length(stack) <= 2000),
  platform text not null default '' check (char_length(platform) <= 40),
  version text not null default '' check (char_length(version) <= 40),
  agent text not null default '' check (char_length(agent) <= 60),
  n int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, fp)
);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

-- Única forma de escribir: con la clave pública, con o sin sesión. Como mucho 2000 errores distintos al día.
create or replace function public.report_client_error(
  p_fp text, p_message text, p_source text default '', p_stack text default '',
  p_platform text default '', p_version text default '', p_agent text default '')
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Madrid')::date;
begin
  if p_fp is null or p_message is null or char_length(p_fp) not between 1 and 64 then return; end if;
  update public.client_errors set n = n + 1, last_at = now() where day = d and fp = p_fp;
  if found then return; end if;
  if (select count(*) from public.client_errors where day = d) >= 2000 then return; end if;
  -- limpieza: el primer error nuevo de cada día borra los de hace más de 30 días
  if not exists (select 1 from public.client_errors where day = d) then
    delete from public.client_errors where day < d - 30;
  end if;
  insert into public.client_errors (day, fp, message, source, stack, platform, version, agent)
  values (d, p_fp, left(p_message, 500), left(coalesce(p_source, ''), 200), left(coalesce(p_stack, ''), 2000),
          left(coalesce(p_platform, ''), 40), left(coalesce(p_version, ''), 40), left(coalesce(p_agent, ''), 60))
  on conflict (day, fp) do update set n = public.client_errors.n + 1, last_at = now();
end;
$$;
revoke all on function public.report_client_error(text, text, text, text, text, text, text) from public;
grant execute on function public.report_client_error(text, text, text, text, text, text, text) to anon, authenticated;
