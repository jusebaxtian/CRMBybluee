-- IPs bloqueadas (1 dic 2026, pedido por Sebastian): desde una IP de la lista no se
-- puede abrir ninguna pagina del CRM (ni login ni registro). La revisa el proxy en
-- cada pedido (con un cache corto). Las agrega y quita el administrador desde la
-- ficha del cliente en Admin > Workspaces.

create table if not exists public.ips_bloqueadas (
  ip text primary key,
  workspace_id uuid references public.workspaces(id) on delete set null,
  motivo text,
  creado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.ips_bloqueadas enable row level security;
drop policy if exists ips_bloqueadas_admin on public.ips_bloqueadas;
create policy ips_bloqueadas_admin on public.ips_bloqueadas for all using (is_platform_admin()) with check (is_platform_admin());
grant select, insert, update, delete on public.ips_bloqueadas to authenticated;
grant all on public.ips_bloqueadas to service_role;

-- La pregunta que hace el proxy, para cualquier visitante (anonimo o con sesion).
-- Solo responde si/no: no deja ver la lista.
create or replace function public.ip_bloqueada(p_ip text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from ips_bloqueadas where ip = p_ip);
$$;
revoke all on function public.ip_bloqueada(text) from public;
grant execute on function public.ip_bloqueada(text) to anon, authenticated, service_role;

-- Las IP conocidas de un espacio (registro, sesiones e inicios de sesion de sus
-- usuarios), sin la red interna del servidor. Solo para el administrador.
create or replace function public.admin_ips_de_espacio(p_workspace uuid)
returns table (ip text, fuentes text, ultima timestamptz, bloqueada boolean)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not is_platform_admin() then
    raise exception 'No autorizado.';
  end if;
  return query
  with usuarios as (select user_id from workspace_members where workspace_id = p_workspace),
  todas as (
    select w.signup_ip::text ip, 'registro'::text fuente, w.created_at cuando from workspaces w where w.id = p_workspace and w.signup_ip is not null
    union all select host(s.ip), 'sesión', coalesce(s.updated_at, s.created_at) from auth.sessions s join usuarios u on u.user_id = s.user_id where s.ip is not null
    union all select a.ip_address, 'inicio de sesión', a.created_at from auth.audit_log_entries a join usuarios u on a.payload->>'actor_id' = u.user_id::text where coalesce(a.ip_address, '') <> ''
  )
  select t.ip, string_agg(distinct t.fuente, ', '), max(t.cuando), exists (select 1 from ips_bloqueadas b where b.ip = t.ip)
  from todas t
  where t.ip !~ '^(127\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)'
  group by t.ip
  order by max(t.cuando) desc;
end;
$$;
revoke all on function public.admin_ips_de_espacio(uuid) from public, anon;
grant execute on function public.admin_ips_de_espacio(uuid) to authenticated, service_role;
