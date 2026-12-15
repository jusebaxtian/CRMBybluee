-- 0206: mañanas de asesoria (16 al 18 dic 2026), pagina publica /asesorias.
--
-- Cada reserva es una cita normal de la Agenda (agenda_eventos) con
-- origen = 'asesoria'. Este indice impide que dos personas queden en el mismo
-- horario aunque reserven al mismo tiempo. Si la cita se cancela (en la Agenda o
-- en Google), el horario vuelve a quedar libre solo.
create unique index if not exists agenda_eventos_asesoria_horario_unico
  on public.agenda_eventos (inicio)
  where origen = 'asesoria' and estado = 'confirmado';
