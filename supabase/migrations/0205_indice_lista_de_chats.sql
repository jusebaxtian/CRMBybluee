-- Lista de chats (15 dic 2026): se filtra por espacio y se ordena por el ultimo
-- mensaje, pero no habia indice para ese orden y se leian todos los chats del
-- espacio (12.000 en el mas grande) para mostrar 50. Aplicado en produccion el
-- 15 dic 2026 con CONCURRENTLY: no bloquea la tabla mientras se crea.
create index concurrently if not exists conversations_workspace_last_message_idx
  on public.conversations (workspace_id, last_message_at desc);
