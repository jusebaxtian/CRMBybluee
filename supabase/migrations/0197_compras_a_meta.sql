-- Compras a Meta (Conversions API para mensajeria, 1 dic 2026). El envio tenia el
-- formato viejo (ctwa_clid suelto, sin cuenta de WhatsApp ni valor). Ahora:
--   * cada etiqueta de compra lleva el valor de la venta (tags.valor_compra_cents),
--   * cada compra enviada queda registrada: no se repite (Meta no quita
--     duplicados) y se ve en Configuracion si Meta la recibio o que error dio.

alter table public.tags add column if not exists valor_compra_cents bigint check (valor_compra_cents is null or valor_compra_cents >= 0);

create table if not exists public.meta_compras_enviadas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  whatsapp_account_id uuid references public.whatsapp_accounts(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  ctwa_clid text not null,
  dataset_id text,
  valor_cents bigint,
  moneda text not null default 'COP',
  estado text not null check (estado in ('enviada', 'error')),
  detalle text,
  created_at timestamptz not null default now()
);
-- Una compra por clic de anuncio: si la etiqueta se quita y se vuelve a poner, no se repite.
create unique index if not exists meta_compras_por_clic on public.meta_compras_enviadas (workspace_id, ctwa_clid) where estado = 'enviada';
create index if not exists meta_compras_por_linea on public.meta_compras_enviadas (whatsapp_account_id, created_at desc);

alter table public.meta_compras_enviadas enable row level security;
drop policy if exists meta_compras_leer on public.meta_compras_enviadas;
create policy meta_compras_leer on public.meta_compras_enviadas for select
  using (is_platform_admin() or is_workspace_member(workspace_id));
grant select on public.meta_compras_enviadas to authenticated;
grant all on public.meta_compras_enviadas to service_role;
