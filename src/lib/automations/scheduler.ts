import { createAdminClient } from "@/lib/supabase/admin";
import { idsDeEspaciosPausados, listaParaExcluir } from "@/lib/billing/pausa";
import { resumeAutomationRun, isContactExcludedFromFollowups, ejecutarRespuestaRapida } from "@/lib/automations/engine";
import {
  conversacionActiva,
  enSilencio,
  finDelSilencio,
  horariosDeSilencio,
  ultimoEntranteDelContacto,
  ventanaAbierta,
} from "@/lib/silencio";

/** Pasos que mandan algo al cliente y dependen de la ventana de 24 h (las plantillas no). */
function necesitaVentana(actionType: string | null | undefined): boolean {
  return !!actionType && actionType.startsWith("send_") && actionType !== "send_template";
}

/**
 * Si un paso vencido en pleno horario de silencio se corre al final del silencio.
 *
 * Las plantillas de un SEGUIMIENTO (no_reply) tambien esperan (4 dic 2026): un
 * seguimiento que llega a las 3 a. m. es un mensaje perdido. Las plantillas de
 * las demas automatizaciones siguen saliendo normal, como desde 0192. Nada se
 * frena si el cliente esta escribiendo ahora mismo.
 */
export function debePosponerPorSilencio(p: {
  actionType: string | null | undefined;
  triggerType: string | null | undefined;
  conversacionActiva: boolean;
}): boolean {
  if (p.conversacionActiva) return false;
  if (p.actionType !== "send_template") return true;
  return p.triggerType === "no_reply";
}

// Picks up automation actions that were deferred with a delay and are now
// due, and resumes them from where they left off. Runs in-process (see
// instrumentation.ts) since there's no external job queue — each due run is
// claimed (deleted, and the delete verified to have removed the row) before
// executing, so neither a slow tick nor a second process can double-send it.
export async function processDueAutomationRuns() {
  const supabase = createAdminClient();

  // A paused row (contact replied — see handle_message_for_followups()) has
  // an old run_at that's already in the past, but must NOT fire until the
  // next outbound message re-arms it 30 minutes out and clears the pause.
  // Las cuentas con el plan vencido se saltan sin tocar sus pendientes: corren
  // cuando paguen (16 nov 2026).
  const pausados = listaParaExcluir(await idsDeEspaciosPausados(supabase));
  let consulta = supabase
    .from("automation_pending_runs")
    .select("id, workspace_id, automation_id, contact_id, next_position, pospuesta_por_silencio, automations(trigger_type)")
    .eq("paused", false)
    .lte("run_at", new Date().toISOString());
  if (pausados) consulta = consulta.not("workspace_id", "in", pausados);
  const { data: dueRuns } = await consulta.limit(50);

  // Horario de silencio (0192): los pasos que el CRM envia por su cuenta se mueven
  // al final del silencio, salvo si el cliente esta escribiendo ahora. Las
  // plantillas solo esperan en los seguimientos (ver debePosponerPorSilencio).
  const silencios = await horariosDeSilencio(supabase, (dueRuns ?? []).map((r) => r.workspace_id as string));
  const ahora = new Date();
  const accionDe = async (automationId: string, posicion: number) => {
    const { data } = await supabase
      .from("automation_actions")
      .select("action_type")
      .eq("automation_id", automationId)
      .eq("position", posicion)
      .maybeSingle();
    return (data?.action_type as string | undefined) ?? null;
  };

  for (const run of dueRuns ?? []) {
    const horario = silencios.get(run.workspace_id as string);
    if (horario && enSilencio(horario, ahora)) {
      const entrante = await ultimoEntranteDelContacto(supabase, run.contact_id as string);
      const tipoDisparo = (run.automations as unknown as { trigger_type: string } | null)?.trigger_type;
      if (
        debePosponerPorSilencio({
          actionType: await accionDe(run.automation_id as string, run.next_position as number),
          triggerType: tipoDisparo,
          conversacionActiva: conversacionActiva(entrante, ahora),
        })
      ) {
        await supabase
          .from("automation_pending_runs")
          .update({ run_at: finDelSilencio(horario, ahora).toISOString(), pospuesta_por_silencio: true })
          .eq("id", run.id);
        continue;
      }
    }

    // Se comprueba que el borrado se haya llevado la fila, no solo que no
    // diera error. Un DELETE que no encuentra nada devuelve error nulo: con
    // dos procesos, los dos leen la misma tarea vencida, los dos la borran, y
    // el segundo seguiria adelante creyendo que la reclamo. El mensaje le
    // llegaria dos veces al cliente.
    //
    // `.select("id")` hace que PostgREST devuelva las filas borradas, y solo
    // una de las dos carreras recibe una.
    const { data: reclamada, error: claimError } = await supabase
      .from("automation_pending_runs")
      .delete()
      .eq("id", run.id)
      .select("id")
      .maybeSingle();
    if (claimError || !reclamada) continue;

    // If this due run is the WAIT_FOR_REPLY_TIMEOUT_SECONDS fallback for a
    // "wait_for_reply" step (see engine.ts), the contact never answered in
    // time — cancel the matching reply-wait so a late reply doesn't ALSO
    // resume this same step again. A no-op for every other kind of run,
    // since those never have a matching row here.
    await supabase
      .from("automation_reply_waits")
      .delete()
      .eq("automation_id", run.automation_id)
      .eq("contact_id", run.contact_id)
      .eq("next_position", run.next_position);

    // A "No interesados" tag (or the conversation's own toggle) may have
    // been applied any time during the wait — re-check right before firing,
    // not just when the sequence was first scheduled.
    const triggerType = (run.automations as unknown as { trigger_type: string } | null)?.trigger_type;
    if (triggerType === "no_reply" && (await isContactExcludedFromFollowups(supabase, run.contact_id))) {
      continue;
    }

    // Se retoma despues del silencio: un texto que ya no cabe en la ventana de
    // 24 h no sale (Meta lo rechazaria). Una plantilla o una etiqueta si.
    // Antes eso cortaba la secuencia entera y las plantillas de despues nunca
    // salian (4 dic 2026); ahora solo se salta ese paso y sigue con el resto.
    let saltarPaso = false;
    if (run.pospuesta_por_silencio && necesitaVentana(await accionDe(run.automation_id as string, run.next_position as number))) {
      const entrante = await ultimoEntranteDelContacto(supabase, run.contact_id as string);
      if (!ventanaAbierta(entrante, new Date())) saltarPaso = true;
    }

    await resumeAutomationRun(
      supabase,
      { id: run.automation_id, workspace_id: run.workspace_id },
      run.contact_id,
      run.next_position,
      { saltarPaso }
    );
  }
}

/**
 * Retoma las respuestas rapidas cuyo siguiente mensaje ya cumplio su espera.
 * Se reclama cada fila (borrado verificado) antes de enviar, igual que las
 * automatizaciones, para que dos procesos no manden el mensaje dos veces.
 */
export async function processDueQuickReplyRuns() {
  const supabase = createAdminClient();

  const pausados = listaParaExcluir(await idsDeEspaciosPausados(supabase));
  let consulta = supabase
    .from("respuesta_rapida_pendientes")
    .select("id, workspace_id, quick_reply_id, contact_id, next_position")
    .lte("run_at", new Date().toISOString());
  if (pausados) consulta = consulta.not("workspace_id", "in", pausados);
  const { data: vencidas } = await consulta.order("run_at").limit(50);

  for (const run of vencidas ?? []) {
    const { data: reclamada, error } = await supabase
      .from("respuesta_rapida_pendientes")
      .delete()
      .eq("id", run.id)
      .select("id")
      .maybeSingle();
    if (error || !reclamada) continue;

    try {
      await ejecutarRespuestaRapida(
        supabase,
        { id: run.quick_reply_id, workspace_id: run.workspace_id },
        run.contact_id,
        { desde: run.next_position }
      );
    } catch (err) {
      console.error(`respuesta rápida pendiente ${run.id} falló:`, err);
    }
  }
}
