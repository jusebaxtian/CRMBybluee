-- Historial de cambios de asesor de un chat (10 dic 2026).
--
-- Un chat que ya tiene asesor se queda con el (las automatizaciones y los
-- flujos ya no lo cambian, ver lib/automations/engine.ts). Si alguien lo
-- cambia a mano, queda registrado en el chat: "Estaba asignado a X y paso a Y.
-- Accion realizada por Z".
--
-- Se registra con un disparador para que ningun camino se escape (bandeja,
-- API publica, eliminar un asesor...). Los nombres se guardan como quedaron en
-- ese momento: si despues alguien cambia su nombre o se borra, el historial no
-- cambia.

create table if not exists public.conversacion_asignaciones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  de_agente uuid,
  de_nombre text,
  a_agente uuid,
  a_nombre text,
  -- Null = lo hizo el sistema (una automatizacion, la API o eliminar un asesor).
  por_usuario uuid,
  por_nombre text,
  created_at timestamptz not null default now()
);

create index if not exists conversacion_asignaciones_chat_idx
  on public.conversacion_asignaciones (conversation_id, created_at);

alter table public.conversacion_asignaciones enable row level security;

-- Lo ve quien puede ver el chat (la politica de conversations se aplica dentro).
drop policy if exists conversacion_asignaciones_ver on public.conversacion_asignaciones;
create policy conversacion_asignaciones_ver on public.conversacion_asignaciones
  for select using (exists (select 1 from public.conversations c where c.id = conversation_id));

revoke insert, update, delete on public.conversacion_asignaciones from anon, authenticated;
grant select on public.conversacion_asignaciones to authenticated;

create or replace function public.nombre_de_usuario(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), u.email)
  from auth.users u
  where u.id = p_user;
$$;
revoke all on function public.nombre_de_usuario(uuid) from public, anon, authenticated;

create or replace function public.registrar_cambio_de_asesor()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_por uuid := auth.uid();
  v_por_nombre text;
begin
  -- Solo los cambios: la primera asignacion de un chat sin asesor no se anota.
  if old.assigned_agent_id is null or old.assigned_agent_id is not distinct from new.assigned_agent_id then
    return new;
  end if;

  if v_por is not null then
    v_por_nombre := case
      when exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = v_por)
        then public.nombre_de_usuario(v_por)
      else 'Soporte Bybluee'
    end;
  end if;

  insert into public.conversacion_asignaciones
    (workspace_id, conversation_id, de_agente, de_nombre, a_agente, a_nombre, por_usuario, por_nombre)
  values (
    new.workspace_id,
    new.id,
    old.assigned_agent_id,
    public.nombre_de_usuario(old.assigned_agent_id),
    new.assigned_agent_id,
    case when new.assigned_agent_id is null then null else public.nombre_de_usuario(new.assigned_agent_id) end,
    v_por,
    v_por_nombre
  );
  return new;
end;
$$;
revoke all on function public.registrar_cambio_de_asesor() from public, anon, authenticated;

drop trigger if exists conversations_cambio_de_asesor on public.conversations;
create trigger conversations_cambio_de_asesor
  after update of assigned_agent_id on public.conversations
  for each row
  when (old.assigned_agent_id is distinct from new.assigned_agent_id)
  execute function public.registrar_cambio_de_asesor();
