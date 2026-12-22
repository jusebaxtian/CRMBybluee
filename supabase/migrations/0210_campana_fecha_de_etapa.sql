-- Campañas desde Admin > Leads con el mismo rango de fechas (22 dic 2026).
--
-- Leads filtra por la fecha en que el contacto llego a una etapa (por ejemplo,
-- "llego a Frio en diciembre"). La campaña que se crea desde ahi guarda ese
-- filtro para que al editarla no se pierda y la audiencia no crezca sin aviso.
-- Sin fechas no filtra, como hasta ahora.
alter table public.campaigns
  add column if not exists audience_etapa_fecha_de text,
  add column if not exists audience_etapa_desde date,
  add column if not exists audience_etapa_hasta date;

alter table public.campaigns
  drop constraint if exists campaigns_audience_etapa_fecha_de_check;
alter table public.campaigns
  add constraint campaigns_audience_etapa_fecha_de_check
  check (audience_etapa_fecha_de is null or audience_etapa_fecha_de in ('frio', 'tibio', 'caliente', 'pago', 'inactivo', 'no_interesado'));

select pg_notify('pgrst', 'reload schema');
