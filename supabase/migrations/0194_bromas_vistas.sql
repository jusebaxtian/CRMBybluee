-- Broma del Dia de los Santos Inocentes (28 dic 2026, aprobada por Sebastian):
-- una pantalla de "tu plataforma ha sido cerrada" que a los segundos revela
-- "¡Caiste!". Se muestra UNA sola vez por persona: aqui queda quien ya la vio,
-- para que no se repita al recargar ni en otro computador o celular.

create table if not exists public.bromas_vistas (
  user_id uuid not null references auth.users(id) on delete cascade,
  broma text not null,
  workspace_id uuid references public.workspaces(id) on delete set null,
  visto_el timestamptz not null default now(),
  primary key (user_id, broma)
);

alter table public.bromas_vistas enable row level security;

drop policy if exists bromas_vistas_propias_leer on public.bromas_vistas;
create policy bromas_vistas_propias_leer on public.bromas_vistas
  for select using (user_id = auth.uid() or is_platform_admin());

drop policy if exists bromas_vistas_propias_marcar on public.bromas_vistas;
create policy bromas_vistas_propias_marcar on public.bromas_vistas
  for insert with check (user_id = auth.uid());

grant select, insert on public.bromas_vistas to authenticated;
grant all on public.bromas_vistas to service_role;
