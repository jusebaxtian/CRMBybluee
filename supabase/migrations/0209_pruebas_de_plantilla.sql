-- "Probar plantilla" (19 dic 2026): cada prueba se manda a un numero suelto, sin
-- crear contacto ni chat. Meta avisa despues si la entrego o por que fallo, y sin
-- una fila donde anotarlo ese aviso se perdia. Solo la lee y escribe el servidor;
-- no se guarda el numero. Se borran solas a los 7 dias (al enviar otra prueba).
create table if not exists public.plantillas_pruebas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  wa_message_id text not null,
  status text not null default 'sent',
  error_detail text,
  created_at timestamptz not null default now()
);
create unique index if not exists plantillas_pruebas_wa_message_id on public.plantillas_pruebas (wa_message_id);
create index if not exists plantillas_pruebas_por_espacio on public.plantillas_pruebas (workspace_id, created_at desc);

alter table public.plantillas_pruebas enable row level security;
revoke all on public.plantillas_pruebas from anon, authenticated;
grant all on public.plantillas_pruebas to service_role;
