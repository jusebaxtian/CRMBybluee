-- Adjunto que se envia solo en la primera respuesta de la IA en un chat (5 dic 2026).
-- Medi pidio mandar siempre una imagen de bienvenida al empezar; con instrucciones largas
-- el modelo a veces no ponia el marcador, asi que ahora lo manda el CRM sin preguntarle.
alter table public.ai_agent_media add column if not exists enviar_al_iniciar boolean not null default false;
