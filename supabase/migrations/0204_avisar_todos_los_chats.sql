-- "Avisarme de todos los chats" (12 dic 2026).
--
-- Hasta ahora el aviso al celular de un mensaje entrante le llegaba solo al
-- asesor del chat (o, si no tenia, a los duenos y administradores). Un dueno o
-- administrador que quiere controlar que su equipo responda puede encender esta
-- casilla en la campanita y recibir el aviso de TODOS los chats del espacio,
-- sean de quien sean. Por defecto apagada para no llenar el celular de nadie.
--
-- Se cambia desde la app con el cliente de servicio (accion
-- cambiarAvisarTodosLosChats), por eso no hace falta tocar las politicas.

alter table public.workspace_members
  add column if not exists avisar_todos_los_chats boolean not null default false;

-- Sebastian (dueno de Bybluee) lo pidio encendido.
update public.workspace_members
   set avisar_todos_los_chats = true
 where user_id = '8a5fe91c-d677-4631-83d3-210142b476ed'
   and workspace_id = '3e4ff27d-50e9-484d-a5cb-e11bd1b5ae5f';
