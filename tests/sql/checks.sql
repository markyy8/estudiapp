-- Comprobaciones de las funciones de la IA del servidor y del registro de errores, después de las migraciones.
-- Cualquier fallo lanza una excepción y psql (ON_ERROR_STOP) termina con error.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test');

-- ai_take: cupo por persona y tope global
do $$
declare u uuid := '00000000-0000-0000-0000-00000000000a'; r int;
begin
  r := public.ai_take(u, 'assist', 2, 100, true);  assert r = 1, 'first call leaves 1, got ' || r;
  r := public.ai_take(u, 'assist', 2, 100, true);  assert r = 0, 'second call leaves 0, got ' || r;
  r := public.ai_take(u, 'assist', 2, 100, true);  assert r = -1, 'third call is over the per-person quota, got ' || r;
  r := public.ai_take(u, 'create', 5, 2, true);    assert r = -2, 'global cap reached, got ' || r;
  perform public.ai_refund(u, 'assist');
  r := public.ai_take(u, 'assist', 2, 100, false); assert r = 1, 'a refund gives the use back, got ' || r;
end $$;

-- ai_burst_take: como mucho p_max por minuto
do $$
declare u uuid := '00000000-0000-0000-0000-00000000000a';
begin
  assert public.ai_burst_take(u, 2), 'first in the minute';
  assert public.ai_burst_take(u, 2), 'second in the minute';
  assert not public.ai_burst_take(u, 2), 'third in the minute is refused';
  update public.ai_burst set window_start = now() - interval '2 minutes' where user_id = u;
  assert public.ai_burst_take(u, 2), 'a new minute starts over';
end $$;

-- ai_spend: suma por día y mes
do $$
declare s jsonb;
begin
  perform public.ai_spend_add(1000, 2000, 5300);
  perform public.ai_spend_add(10, 20, 700);
  s := public.ai_spend_now();
  assert (s->>'day')::bigint = 6000 and (s->>'month')::bigint = 6000, 'spend adds up: ' || s::text;
  assert (select calls from public.ai_spend) = 2, 'two calls';
end $$;

-- report_client_error: agrupa iguales, limpia lo viejo, respeta el máximo diario
do $$
begin
  perform public.report_client_error('fp1', 'TypeError: x', 'core.js:1:2', '', 'web', 'abc', 'Chrome 1 · Linux');
  perform public.report_client_error('fp1', 'TypeError: x', 'core.js:1:2', '', 'web', 'abc', 'Chrome 1 · Linux');
  assert (select n from public.client_errors where fp = 'fp1') = 2, 'same error counted twice in one row';
  perform public.report_client_error(repeat('x', 65), 'too long fp');
  assert not exists (select 1 from public.client_errors where message = 'too long fp'), 'bad fingerprint ignored';
  perform public.report_client_error('fp2', repeat('m', 900), repeat('s', 900), repeat('k', 9000), repeat('p', 99), repeat('v', 99), repeat('a', 99));
  assert (select char_length(message) from public.client_errors where fp = 'fp2') = 500, 'long fields are cut, not rejected';
end $$;

-- permisos: anon y authenticated solo pueden mandar errores, no leerlos, ni tocar el gasto ni los cupos
set local role anon;
do $$ begin perform public.report_client_error('fp3', 'from anon'); end $$;
do $$ begin
  begin perform 1 from public.client_errors; raise exception 'anon could read client_errors';
  exception when insufficient_privilege then null; end;
  begin perform public.ai_spend_add(1, 1, 1); raise exception 'anon could add spend';
  exception when insufficient_privilege then null; end;
  begin perform public.ai_take('00000000-0000-0000-0000-00000000000a', 'assist', 99, 99, true); raise exception 'anon could take AI quota';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin perform 1 from public.ai_spend; raise exception 'authenticated could read ai_spend';
  exception when insufficient_privilege then null; end;
  begin perform public.ai_burst_take('00000000-0000-0000-0000-00000000000a', 99); raise exception 'authenticated could use ai_burst_take';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin assert exists (select 1 from public.client_errors where fp = 'fp3'), 'anon could not report an error'; end $$;

-- user_subjects: cada cuenta ve y escribe solo lo suyo; los invitados no suben; máximo 60; quitar deja una marca sin banco
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'b@test');
set local role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true); end $$;
insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000a', 'so', 'SO', '{"nombre":"SO"}');
do $$ begin
  begin insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000b', 'x', 'X', '{}'); raise exception 'wrote a row for another user';
  exception when insufficient_privilege then null; end;
  insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000a', 'so', '', '{"x":1}')
    on conflict (user_id, sid) do update set deleted = true, updated_at = now();
  assert (select deleted and bank is null from public.user_subjects where sid = 'so'), 'removing keeps a mark without the bank';
  for i in 1..60 loop insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000a', 's' || i, 'S', '{}'); end loop;
  begin insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000a', 's61', 'S', '{}'); raise exception 'more than 60 subjects';
  exception when check_violation then null; end;
  update public.user_subjects set bank = '{"y":2}' where sid = 's1'; -- cambiar una de las 60 sí se puede
end $$;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true); end $$;
do $$ begin assert (select count(*) from public.user_subjects) = 0, 'saw another user''s subjects'; end $$;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated","is_anonymous":true}', true); end $$;
do $$ begin
  begin insert into public.user_subjects (user_id, sid, nombre, bank) values ('00000000-0000-0000-0000-00000000000b', 'g', 'G', '{}'); raise exception 'a guest uploaded a subject';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;

-- borrar una cuenta no puede fallar por las tablas nuevas
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
do $$ begin assert not exists (select 1 from public.user_subjects where user_id = '00000000-0000-0000-0000-00000000000a'), 'subjects go with the account'; end $$;
rollback;
\echo 'sql checks: ok'
