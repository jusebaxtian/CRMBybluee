-- Equipo de soporte (1 dic 2026, pedido por Sebastian): un vendedor/asesor de
-- Bybluee (Santiago) puede entrar en "modo soporte" al espacio de CUALQUIER
-- cliente, sin ser administrador de la plataforma.
--
-- Como funciona:
--   * equipo_soporte: quien tiene el permiso (lo activa el administrador).
--   * sesiones_soporte: el UNICO espacio que esa persona esta atendiendo ahora
--     (vence a las 4 horas). La base solo le abre ese espacio: is_workspace_member
--     y workspace_role lo tratan como administrador de ESE espacio y de ningun otro.
--   * registro_soporte: cada entrada y salida, para saber quien entro a que.
-- Lo de la plataforma (pagos globales, vendedores, planes, configuracion) sigue
-- siendo solo del administrador. Facturacion y usuarios del cliente se bloquean
-- en la app.

create table if not exists public.equipo_soporte (
  user_id uuid primary key references auth.users(id) on delete cascade,
  activo boolean not null default true,
  creado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.sesiones_soporte (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  desde timestamptz not null default now(),
  vence timestamptz not null
);

create table if not exists public.registro_soporte (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  workspace_id uuid references public.workspaces(id) on delete set null,
  accion text not null check (accion in ('entro', 'salio')),
  creado_el timestamptz not null default now()
);
create index if not exists registro_soporte_por_espacio on public.registro_soporte (workspace_id, creado_el desc);

alter table public.equipo_soporte enable row level security;
alter table public.sesiones_soporte enable row level security;
alter table public.registro_soporte enable row level security;

drop policy if exists equipo_soporte_leer on public.equipo_soporte;
create policy equipo_soporte_leer on public.equipo_soporte for select using (user_id = auth.uid() or is_platform_admin());
drop policy if exists equipo_soporte_admin on public.equipo_soporte;
create policy equipo_soporte_admin on public.equipo_soporte for all using (is_platform_admin()) with check (is_platform_admin());

drop policy if exists sesiones_soporte_leer on public.sesiones_soporte;
create policy sesiones_soporte_leer on public.sesiones_soporte for select using (user_id = auth.uid() or is_platform_admin());

drop policy if exists registro_soporte_admin on public.registro_soporte;
create policy registro_soporte_admin on public.registro_soporte for select using (is_platform_admin());

grant select on public.equipo_soporte, public.sesiones_soporte to authenticated;
grant insert, update, delete on public.equipo_soporte to authenticated;
grant select on public.registro_soporte to authenticated;
grant all on public.equipo_soporte, public.sesiones_soporte, public.registro_soporte to service_role;

-- ¿Quien llama esta en el equipo de soporte (activo)?
create or replace function public.es_equipo_soporte()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from equipo_soporte where user_id = auth.uid() and activo);
$$;

-- ¿Quien llama esta atendiendo ESTE espacio ahora mismo?
create or replace function public.soporte_en(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from sesiones_soporte s
    join equipo_soporte e on e.user_id = s.user_id and e.activo
    where s.user_id = auth.uid() and s.workspace_id = p_workspace and s.vence > now()
  );
$$;

-- Miembro del espacio, o del equipo de soporte atendiendolo ahora.
create or replace function public.is_workspace_member(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from workspace_members
    where workspace_id = target_workspace_id and user_id = auth.uid()
  ) or soporte_en(target_workspace_id);
$$;

-- Rol en el espacio. En soporte: 'admin' (configura el espacio; la facturacion y
-- los usuarios del cliente los bloquea la app).
create or replace function public.workspace_role(target_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from workspace_members where workspace_id = target_workspace_id and user_id = auth.uid() limit 1),
    case when soporte_en(target_workspace_id) then 'admin' end
  );
$$;

-- Entrar al espacio de un cliente (abre la sesion por 4 horas y deja registro).
create or replace function public.iniciar_soporte(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not es_equipo_soporte() then
    raise exception 'No autorizado.';
  end if;
  if not exists (select 1 from workspaces where id = p_workspace) then
    raise exception 'El espacio no existe.';
  end if;
  insert into sesiones_soporte (user_id, workspace_id, desde, vence)
  values (auth.uid(), p_workspace, now(), now() + interval '4 hours')
  on conflict (user_id) do update set workspace_id = excluded.workspace_id, desde = excluded.desde, vence = excluded.vence;
  insert into registro_soporte (user_id, workspace_id, accion) values (auth.uid(), p_workspace, 'entro');
end;
$$;

-- Salir del espacio (cierra la sesion y deja registro).
create or replace function public.terminar_soporte()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ws uuid;
begin
  delete from sesiones_soporte where user_id = auth.uid() returning workspace_id into v_ws;
  if v_ws is not null then
    insert into registro_soporte (user_id, workspace_id, accion) values (auth.uid(), v_ws, 'salio');
  end if;
end;
$$;

revoke all on function public.es_equipo_soporte() from public, anon;
revoke all on function public.soporte_en(uuid) from public, anon;
revoke all on function public.iniciar_soporte(uuid) from public, anon;
revoke all on function public.terminar_soporte() from public, anon;
grant execute on function public.es_equipo_soporte(), public.soporte_en(uuid), public.iniciar_soporte(uuid), public.terminar_soporte() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Las reglas principales (contactos, chats, mensajes...) no usan
-- is_workspace_member: consultan workspace_members directo y dejan pasar al
-- administrador con is_platform_admin(). Donde dice "es administrador" se agrega
-- "o es el equipo de soporte atendiendo ESTE espacio". sesion_soporte_ws() se
-- evalua UNA vez por consulta (SELECT ...), no fila por fila: a los clientes no
-- se les pone mas lenta la base.
-- ---------------------------------------------------------------------------

-- El espacio que quien llama esta atendiendo como equipo de soporte, o null.
create or replace function public.sesion_soporte_ws()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.workspace_id
  from sesiones_soporte s
  join equipo_soporte e on e.user_id = s.user_id and e.activo
  where s.user_id = auth.uid() and s.vence > now()
  limit 1;
$$;
revoke all on function public.sesion_soporte_ws() from public, anon;
grant execute on function public.sesion_soporte_ws() to authenticated, service_role;

do $$
declare
  -- tabla -> expresion que dice "esta fila es del espacio en soporte".
  -- Fuera a proposito: pagos, suscripciones, compras de cursos (facturacion),
  -- vendedores, invitaciones, Juanes, leads de Bybluee y registros del admin.
  reglas jsonb := jsonb_build_object(
    'agenda_ajustes', 'workspace_id = (SELECT sesion_soporte_ws())',
    'agenda_eventos', 'workspace_id = (SELECT sesion_soporte_ws())',
    'ai_agent_media', 'workspace_id = (SELECT sesion_soporte_ws())',
    'ai_agents', 'workspace_id = (SELECT sesion_soporte_ws())',
    'automation_pending_runs', 'workspace_id = (SELECT sesion_soporte_ws())',
    'automation_reply_waits', 'workspace_id = (SELECT sesion_soporte_ws())',
    'automations', 'workspace_id = (SELECT sesion_soporte_ws())',
    'campaigns', 'workspace_id = (SELECT sesion_soporte_ws())',
    'contacts', 'workspace_id = (SELECT sesion_soporte_ws())',
    'conversaciones_fijadas', 'workspace_id = (SELECT sesion_soporte_ws())',
    'conversation_opens', 'workspace_id = (SELECT sesion_soporte_ws())',
    'conversations', 'workspace_id = (SELECT sesion_soporte_ws())',
    'flujo_ejecuciones', 'workspace_id = (SELECT sesion_soporte_ws())',
    'flujos', 'workspace_id = (SELECT sesion_soporte_ws())',
    'mensajes_programados', 'workspace_id = (SELECT sesion_soporte_ws())',
    'notification_reads', 'workspace_id = (SELECT sesion_soporte_ws())',
    'quick_replies', 'workspace_id = (SELECT sesion_soporte_ws())',
    'recordatorios', 'workspace_id = (SELECT sesion_soporte_ws())',
    'respuesta_rapida_pendientes', 'workspace_id = (SELECT sesion_soporte_ws())',
    'tags', 'workspace_id = (SELECT sesion_soporte_ws())',
    'templates', 'workspace_id = (SELECT sesion_soporte_ws())',
    'variables_personalizadas', 'workspace_id = (SELECT sesion_soporte_ws())',
    'whatsapp_accounts', 'workspace_id = (SELECT sesion_soporte_ws())',
    'workspace_modulos_extra', 'workspace_id = (SELECT sesion_soporte_ws())',
    'workspace_members', 'workspace_id = (SELECT sesion_soporte_ws())',
    'workspaces', 'id = (SELECT sesion_soporte_ws())',
    'notifications', 'target_workspace_id = (SELECT sesion_soporte_ws())',
    'messages', 'conversation_id IN (SELECT c.id FROM conversations c WHERE c.workspace_id = (SELECT sesion_soporte_ws()))',
    'campaign_recipients', 'campaign_id IN (SELECT c.id FROM campaigns c WHERE c.workspace_id = (SELECT sesion_soporte_ws()))',
    'contact_tags', 'contact_id IN (SELECT c.id FROM contacts c WHERE c.workspace_id = (SELECT sesion_soporte_ws()))',
    'flujo_conexiones', 'flujo_id IN (SELECT f.id FROM flujos f WHERE f.workspace_id = (SELECT sesion_soporte_ws()))',
    'flujo_disparadores', 'flujo_id IN (SELECT f.id FROM flujos f WHERE f.workspace_id = (SELECT sesion_soporte_ws()))',
    'flujo_nodos', 'flujo_id IN (SELECT f.id FROM flujos f WHERE f.workspace_id = (SELECT sesion_soporte_ws()))',
    'flujo_esperas', 'ejecucion_id IN (SELECT e.id FROM flujo_ejecuciones e WHERE e.workspace_id = (SELECT sesion_soporte_ws()))'
  );
  p record;
  extra text;
  nuevo_using text;
  nuevo_check text;
  patron constant text := '\(\s*SELECT is_platform_admin\(\) AS is_platform_admin\)';
  sql text;
begin
  for p in
    select tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and reglas ? tablename
      and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%is_platform_admin%'
      and (coalesce(qual, '') || coalesce(with_check, '')) not ilike '%sesion_soporte_ws%'
  loop
    -- Del equipo del cliente solo se puede LEER (para asignar chats), nunca cambiar.
    if p.tablename = 'workspace_members' and p.cmd <> 'SELECT' then
      continue;
    end if;
    extra := reglas ->> p.tablename;
    nuevo_using := null;
    nuevo_check := null;
    if p.qual is not null and p.qual ilike '%is_platform_admin%' then
      nuevo_using := case when p.qual ~* patron
        then regexp_replace(p.qual, patron, '((SELECT is_platform_admin() AS is_platform_admin) OR (' || extra || '))', 'i')
        else regexp_replace(p.qual, 'is_platform_admin\(\)', '(is_platform_admin() OR (' || extra || '))', 'i') end;
    end if;
    if p.with_check is not null and p.with_check ilike '%is_platform_admin%' then
      nuevo_check := case when p.with_check ~* patron
        then regexp_replace(p.with_check, patron, '((SELECT is_platform_admin() AS is_platform_admin) OR (' || extra || '))', 'i')
        else regexp_replace(p.with_check, 'is_platform_admin\(\)', '(is_platform_admin() OR (' || extra || '))', 'i') end;
    end if;
    sql := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if nuevo_using is not null then sql := sql || format(' using (%s)', nuevo_using); end if;
    if nuevo_check is not null then sql := sql || format(' with check (%s)', nuevo_check); end if;
    if nuevo_using is not null or nuevo_check is not null then
      execute sql;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lo que el equipo de soporte NO puede tocar en el espacio que atiende
-- (decision del 1 dic 2026): facturacion y usuarios del cliente. Son reglas
-- RESTRICTIVAS: se suman a las demas y niegan aunque otra regla permita. Solo
-- actuan sobre el espacio en soporte; a los clientes no les cambia nada (nunca
-- tienen sesion de soporte) y el administrador de la plataforma sigue pudiendo.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  c text;
  cond constant text := '(SELECT is_platform_admin()) OR (SELECT sesion_soporte_ws()) IS NULL OR workspace_id IS DISTINCT FROM (SELECT sesion_soporte_ws())';
begin
  -- Facturacion: ni leer ni cambiar.
  foreach t in array array['payments', 'subscriptions', 'curso_compras'] loop
    execute format('drop policy if exists soporte_sin_facturacion on public.%I', t);
    execute format('create policy soporte_sin_facturacion on public.%I as restrictive for all to authenticated using (%s) with check (%s)', t, cond, cond);
  end loop;
  -- Usuarios del cliente: puede verlos (para asignar chats), no crearlos, cambiarlos ni borrarlos.
  foreach c in array array['insert', 'update', 'delete'] loop
    execute format('drop policy if exists soporte_sin_usuarios_%s on public.workspace_members', c);
    if c = 'insert' then
      execute format('create policy soporte_sin_usuarios_%s on public.workspace_members as restrictive for insert to authenticated with check (%s)', c, cond);
    elsif c = 'update' then
      execute format('create policy soporte_sin_usuarios_%s on public.workspace_members as restrictive for update to authenticated using (%s) with check (%s)', c, cond, cond);
    else
      execute format('create policy soporte_sin_usuarios_%s on public.workspace_members as restrictive for delete to authenticated using (%s)', c, cond);
    end if;
  end loop;
end;
$$;
