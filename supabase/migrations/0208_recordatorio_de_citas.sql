-- 0208: recordatorio de la cita al cliente, con confirmacion (18 dic 2026).
--
-- Solo para las citas que agenda el agente de IA. Cuanto antes se envia vive en
-- ai_agents.agenda_config (recordatorioMin).
set lock_timeout = '5s';

alter table public.agenda_eventos
  -- Cuando se le envio el recordatorio (se marca antes de enviar: nunca sale dos veces).
  add column if not exists recordatorio_cliente_el timestamptz,
  -- Cuando el cliente confirmo que asistira.
  add column if not exists confirmada_el timestamptz,
  -- Desde cuando la cita tiene esta hora: recien agendada no se recuerda enseguida.
  add column if not exists hora_fijada_el timestamptz not null default now();

create index if not exists agenda_eventos_por_recordar
  on public.agenda_eventos (inicio)
  where origen = 'ia' and estado = 'confirmado' and recordatorio_cliente_el is null;

-- Al mover la cita, el aviso al equipo, el recordatorio y la confirmacion vuelven a empezar.
create or replace function public.agenda_eventos_reprogramar_aviso()
returns trigger
language plpgsql
as $$
begin
  if new.inicio is distinct from old.inicio then
    if new.inicio > now() then
      new.aviso_enviado_el := null;
    end if;
    new.recordatorio_cliente_el := null;
    new.confirmada_el := null;
    new.hora_fijada_el := now();
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
