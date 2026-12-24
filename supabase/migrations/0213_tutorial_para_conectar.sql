-- Video junto al boton "Conectar WhatsApp" (24 dic 2026).
--
-- Muchos clientes no encuentran Capacitaciones al conectar su numero. El
-- administrador marca UNA capacitacion como "tutorial para conectar" y al lado
-- de cada boton de conectar sale un enlace que abre ese video.
alter table public.tutoriales
  add column if not exists para_conectar boolean not null default false;

-- Solo una a la vez.
create unique index if not exists tutoriales_un_solo_para_conectar
  on public.tutoriales (para_conectar) where para_conectar;
