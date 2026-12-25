-- 0214: "Primeros pasos" para las cuentas del regalo de Navidad (25 dic 2026).
--
-- Los pasos se marcan solos con lo que ya hay en la base; lo unico que no se
-- puede deducir es si vieron el video, y eso va en una columna.
alter table public.workspaces
  add column if not exists primeros_pasos_video_el timestamptz;

-- Avance de un espacio desde una fecha. Solo lo llama el servidor.
create or replace function public.avance_primeros_pasos(p_workspace uuid, p_desde timestamptz)
returns table(lineas integer, ia_activa boolean, chats integer, respuestas integer, campanas integer)
language sql
stable
security definer
set search_path to 'public'
as $$
  with m as (
    select ms.conversation_id, ms.direction, ms.origen
    from public.messages ms
    join public.conversations c on c.id = ms.conversation_id
    where c.workspace_id = p_workspace and ms.created_at >= p_desde
  )
  select
    (select count(*)::int from public.whatsapp_accounts a where a.workspace_id = p_workspace),
    exists (select 1 from public.ai_agents g where g.workspace_id = p_workspace and g.is_active),
    (select count(distinct conversation_id)::int from m where direction = 'in'),
    -- Solo respuestas de verdad: en un chat donde el cliente escribio, y ni campañas ni avisos.
    (select count(*)::int from m
      where direction = 'out' and coalesce(origen, '') not in ('campana', 'sistema')
        and exists (select 1 from m e where e.conversation_id = m.conversation_id and e.direction = 'in')),
    (select count(*)::int from public.campaigns k where k.workspace_id = p_workspace and k.started_at is not null);
$$;

revoke execute on function public.avance_primeros_pasos(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.avance_primeros_pasos(uuid, timestamptz) to service_role;
