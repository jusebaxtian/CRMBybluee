-- 0207: el agente de IA puede agendar citas (18 dic 2026).
--
-- Es una especialidad opcional de cada agente (apagada por defecto). La IA solo
-- entiende lo que pide el cliente; los horarios libres y la reserva los hace el
-- servidor contra Google Calendar y la Agenda.
set lock_timeout = '5s';

alter table public.ai_agents
  add column if not exists agenda_activa boolean not null default false,
  add column if not exists agenda_config jsonb not null default '{}'::jsonb;

-- Los ultimos horarios que se le ofrecieron al cliente en ese chat (lista de
-- fechas ISO), para entender "el primero" o "la segunda opcion".
alter table public.conversations
  add column if not exists citas_oferta jsonb;

-- Guarda (o mueve, con p_cita) una cita del agente solo si el horario sigue
-- libre. El candado por calendario hace que dos clientes que eligen la misma
-- hora al mismo tiempo pasen de a uno. Devuelve null si ya esta ocupado.
create or replace function public.reservar_cita_ia(
  p_workspace uuid,
  p_conexion uuid,
  p_contacto uuid,
  p_conversacion uuid,
  p_titulo text,
  p_descripcion text,
  p_inicio timestamptz,
  p_fin timestamptz,
  p_margen_min integer default 0,
  p_correo text default null,
  p_con_meet boolean default false,
  p_cita uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_margen interval := make_interval(mins => greatest(0, coalesce(p_margen_min, 0)));
begin
  perform pg_advisory_xact_lock(hashtextextended('cita_ia:' || p_conexion::text, 0));

  if exists (
    select 1 from agenda_eventos
    where conexion_id = p_conexion
      and estado = 'confirmado'
      and (p_cita is null or id <> p_cita)
      and inicio < p_fin + v_margen
      and fin > p_inicio - v_margen
  ) then
    return null;
  end if;

  if p_cita is not null then
    update agenda_eventos
      set inicio = p_inicio, fin = p_fin, updated_at = now()
      where id = p_cita and workspace_id = p_workspace and origen = 'ia' and estado = 'confirmado'
      returning id into v_id;
    return v_id;
  end if;

  insert into agenda_eventos (
    workspace_id, conexion_id, contact_id, conversation_id, titulo, descripcion,
    inicio, fin, invitado_email, invitados, con_meet, estado, origen
  ) values (
    p_workspace, p_conexion, p_contacto, p_conversacion, p_titulo, p_descripcion,
    p_inicio, p_fin, p_correo, case when p_correo is null then '{}'::text[] else array[p_correo] end,
    p_con_meet, 'confirmado', 'ia'
  ) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.reservar_cita_ia(uuid, uuid, uuid, uuid, text, text, timestamptz, timestamptz, integer, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.reservar_cita_ia(uuid, uuid, uuid, uuid, text, text, timestamptz, timestamptz, integer, text, boolean, uuid) to service_role;

notify pgrst, 'reload schema';
