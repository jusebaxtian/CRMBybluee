-- Vendedores: cierre de mes ("Liquidar") (30 nov 2026).
--
-- El administrador pulsa "Liquidar" y en un solo paso, para todos los vendedores:
--   * las comisiones APROBADAS pasan a PAGADAS (con fecha y nota),
--   * se guarda un cierre con lo que vendio y gano cada vendedor en el periodo,
--   * el conteo vuelve a cero: el periodo actual son las ventas sin cierre.
-- Las ventas "por aprobar" no se liquidan: pasan al periodo siguiente y se
-- pagan en el cierre en que ya esten aprobadas. Las anuladas no cuentan.

create table if not exists public.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  cerrada_el timestamptz not null default now(),
  -- Desde cuando corre el periodo: el cierre anterior (null = el primero).
  desde timestamptz,
  nota text,
  licencias int not null default 0,
  vendido_cents bigint not null default 0,
  comision_cents bigint not null default 0,
  creada_por uuid references auth.users(id) on delete set null
);

create table if not exists public.liquidacion_vendedores (
  liquidacion_id uuid not null references public.liquidaciones(id) on delete cascade,
  vendedor_id uuid not null references auth.users(id) on delete cascade,
  licencias int not null default 0,
  vendido_cents bigint not null default 0,
  comision_cents bigint not null default 0,
  primary key (liquidacion_id, vendedor_id)
);

alter table public.ventas_vendedor add column if not exists liquidacion_id uuid references public.liquidaciones(id) on delete set null;
create index if not exists ventas_vendedor_sin_liquidar on public.ventas_vendedor (vendedor_id) where liquidacion_id is null;

alter table public.liquidaciones enable row level security;
alter table public.liquidacion_vendedores enable row level security;
drop policy if exists liquidaciones_admin on public.liquidaciones;
create policy liquidaciones_admin on public.liquidaciones for select using (is_platform_admin());
drop policy if exists liquidacion_vendedores_lectura on public.liquidacion_vendedores;
create policy liquidacion_vendedores_lectura on public.liquidacion_vendedores
  for select using (is_platform_admin() or vendedor_id = auth.uid());
grant select on public.liquidaciones, public.liquidacion_vendedores to authenticated;
grant all on public.liquidaciones, public.liquidacion_vendedores to service_role;

-- Liquidar: todo en una transaccion. Solo el administrador de la plataforma.
-- Devuelve el id del cierre, o null si no habia nada aprobado ni pagado por cerrar.
create or replace function public.liquidar_vendedores(p_nota text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_desde timestamptz;
  v_hay int;
begin
  if not is_platform_admin() then
    raise exception 'No autorizado.';
  end if;

  -- Un cierre a la vez: dos clics seguidos no crean dos cierres.
  perform pg_advisory_xact_lock(hashtext('liquidar_vendedores'));

  select count(*) into v_hay
  from ventas_vendedor
  where liquidacion_id is null and estado in ('aprobada', 'pagada');
  if v_hay = 0 then
    return null;
  end if;

  select max(cerrada_el) into v_desde from liquidaciones;

  insert into liquidaciones (desde, nota, creada_por)
  values (v_desde, nullif(trim(coalesce(p_nota, '')), ''), auth.uid())
  returning id into v_id;

  -- Lo aprobado se paga ahora; lo pagado antes (a mano, venta por venta) tambien
  -- entra al cierre para que el historial del periodo quede completo.
  update ventas_vendedor
     set estado = 'pagada',
         pagada_at = now(),
         nota_pago = coalesce(nullif(trim(coalesce(p_nota, '')), ''), 'Liquidación de mes')
   where liquidacion_id is null and estado = 'aprobada';

  update ventas_vendedor
     set liquidacion_id = v_id
   where liquidacion_id is null and estado = 'pagada';

  insert into liquidacion_vendedores (liquidacion_id, vendedor_id, licencias, vendido_cents, comision_cents)
  select v_id, vendedor_id, count(*), coalesce(sum(monto_cents), 0), coalesce(sum(comision_cents), 0)
  from ventas_vendedor
  where liquidacion_id = v_id
  group by vendedor_id;

  update liquidaciones l
     set licencias = t.licencias, vendido_cents = t.vendido, comision_cents = t.comision
    from (
      select count(*) as licencias, coalesce(sum(monto_cents), 0) as vendido, coalesce(sum(comision_cents), 0) as comision
      from ventas_vendedor where liquidacion_id = v_id
    ) t
   where l.id = v_id;

  return v_id;
end;
$$;

revoke all on function public.liquidar_vendedores(text) from public, anon;
grant execute on function public.liquidar_vendedores(text) to authenticated, service_role;
