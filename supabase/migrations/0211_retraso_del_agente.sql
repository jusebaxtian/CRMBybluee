-- Retraso con "escribiendo..." para el agente de IA de cada cuenta (22 dic 2026).
--
-- Pedido de Sebastian: que el agente no responda en 0 segundos. Se elige
-- cuantos segundos espera desde que llega el mensaje; mientras tanto el cliente
-- ve "escribiendo..." en su WhatsApp. 0 = responde apenas tiene la respuesta,
-- como hasta ahora.
alter table public.ai_agents
  add column if not exists retraso_segundos integer not null default 0;

alter table public.ai_agents drop constraint if exists ai_agents_retraso_segundos_check;
alter table public.ai_agents
  add constraint ai_agents_retraso_segundos_check check (retraso_segundos between 0 and 60);

select pg_notify('pgrst', 'reload schema');
