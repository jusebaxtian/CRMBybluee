-- 0201: regalo de Navidad 2026 para clientes con plan de pago activo.
--
-- El 23 y el 24 de diciembre les sale una ventana para agendar 1 hora gratis
-- con el equipo (26 al 29 dic, 9-11 a. m. y 2-5 p. m.). El evento se crea en el
-- Google Calendar de Sebastian con el correo de la cuenta como invitado.
--
-- Una sola asesoria por espacio (unique workspace_id) y un solo cliente por
-- horario (unique inicio). Se escribe solo desde el servidor (llave de servicio).

create table if not exists public.asesorias_navidad (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  inicio timestamptz not null unique,
  fin timestamptz not null,
  google_event_id text,
  meet_url text,
  created_at timestamptz not null default now()
);

alter table public.asesorias_navidad enable row level security;

drop policy if exists asesorias_navidad_ver on public.asesorias_navidad;
create policy asesorias_navidad_ver on public.asesorias_navidad for select
  using (public.is_platform_admin() or public.is_workspace_member(workspace_id));
