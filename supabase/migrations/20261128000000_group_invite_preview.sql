-- Vista previa de los enlaces de invitación (<sitio>/i/CODIGO).
-- La Pages Function functions/i/[code].js la llama con la clave pública (rol anon) para poner el nombre
-- del grupo en la tarjeta que enseñan WhatsApp, Telegram, iMessage, Discord…
-- Solo devuelve el nombre y el número de miembros, y solo a quien ya tiene el código: ese código basta
-- para unirse al grupo, así que no expone nada que la invitación no dé ya.
create or replace function public.group_preview(p_code text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', g.name,
    'members', (select count(*) from public.group_members m where m.group_id = g.id)
  )
  from public.groups g
  where g.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
  limit 1;
$$;

revoke all on function public.group_preview(text) from public;
grant execute on function public.group_preview(text) to anon, authenticated;
