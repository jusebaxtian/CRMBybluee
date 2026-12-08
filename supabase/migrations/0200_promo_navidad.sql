-- 0200: enlace de registro con promocion (Navidad 2026).
--
-- Un solo enlace para compartir (/signup?promo=navidad) que, hasta el 24 de
-- diciembre a las 11:59:59 p. m. hora Colombia, deja la cuenta nueva activa con
-- el plan "PRO 🎄 Navidad" por 30 dias, sin pago.
--
-- El plan es una copia del PRO (mismos modulos y limites), con precio 0, fuera
-- del catalogo (is_active = false) y marcado no_renovable: al vencer no se puede
-- "renovar"; el cliente activa el PRO normal y sigue su ciclo de pago.

alter table public.plans add column if not exists no_renovable boolean not null default false;

create table if not exists public.promos_registro (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[a-z0-9-]{3,30}$'),
  nombre text not null,
  plan_id uuid not null references public.plans(id),
  dias integer not null check (dias between 1 and 365),
  vence_el timestamptz not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.promos_registro enable row level security;
drop policy if exists promos_registro_admin on public.promos_registro;
create policy promos_registro_admin on public.promos_registro
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- Con que promocion se registro cada espacio (para contar y para Facturacion).
alter table public.workspaces
  add column if not exists promo_registro_id uuid references public.promos_registro(id) on delete set null;

-- Lo que ve la pantalla de registro (sin sesion): solo promociones vigentes.
create or replace function public.promo_registro_publica(p_codigo text)
returns table(nombre text, plan_name text, dias integer, vence_el timestamptz)
language sql
stable
security definer
set search_path to 'public'
as $$
  select pr.nombre, p.name, pr.dias, pr.vence_el
  from public.promos_registro pr
  join public.plans p on p.id = pr.plan_id
  where pr.codigo = lower(trim(p_codigo)) and pr.activo and pr.vence_el > now();
$$;

revoke execute on function public.promo_registro_publica(text) from public;
grant execute on function public.promo_registro_publica(text) to anon, authenticated, service_role;

-- Plan y promocion de Navidad. Copia del PRO ⭐ (cd442287-...).
do $$
declare
  v_pro uuid := 'cd442287-517e-4566-93cf-a11b8481ddfc';
  v_plan uuid;
begin
  select id into v_plan from public.plans where name = 'PRO 🎄 Navidad';
  if v_plan is null then
    insert into public.plans (name, price_cents, currency, billing_cycle, is_active, description,
                              max_agents, max_whatsapp_numbers, badge_label, is_demo, max_contacts,
                              max_bulk_sends, no_renovable)
    select 'PRO 🎄 Navidad', 0, currency, 'monthly', false, description,
           max_agents, max_whatsapp_numbers, null, false, max_contacts,
           max_bulk_sends, true
    from public.plans where id = v_pro
    returning id into v_plan;

    insert into public.plan_modules (plan_id, module_key, limits)
    select v_plan, module_key, limits from public.plan_modules where plan_id = v_pro;
  end if;

  insert into public.promos_registro (codigo, nombre, plan_id, dias, vence_el)
  values ('navidad', 'PRO 🎄 Navidad', v_plan, 30, '2026-12-24 23:59:59.999-05')
  on conflict (codigo) do nothing;
end $$;
