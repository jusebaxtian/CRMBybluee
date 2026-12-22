-- Saludo cuando el primer mensaje de un cliente llega vacio (131060, 22 dic 2026).
--
-- En coexistencia, a veces el primer mensaje llega sin contenido ("Mensaje
-- pendiente de WhatsApp"). Casi siempre Meta lo reenvia en segundos y el CRM lo
-- procesa normal; los que no, dejaban al lead sin respuesta. Ahora, si a los 10
-- segundos sigue vacio, el chat es nuevo y nadie le ha respondido, se le saluda
-- como si hubiera escrito "Hola": con la IA si esta encendida, o con este texto.
-- El cliente nunca se entera de que su mensaje no cargo.
alter table public.workspaces
  add column if not exists saludo_pendiente_activo boolean not null default true,
  add column if not exists saludo_pendiente_texto text;

alter table public.workspaces drop constraint if exists workspaces_saludo_pendiente_texto_check;
alter table public.workspaces
  add constraint workspaces_saludo_pendiente_texto_check check (saludo_pendiente_texto is null or char_length(saludo_pendiente_texto) <= 1000);

select pg_notify('pgrst', 'reload schema');
