import { createAdminClient } from "@/lib/supabase/admin";
import { agendaDelAgente, avisarCita, ejecutarOrden } from "@/lib/agenda/agendar-ia";
import { ORIGEN_AGENDA, type ConfigDeAgenda, type OrdenDeCita } from "@/lib/agenda/citas-ia";
import {
  IDIOMA_CITA,
  PLANTILLA_RECORDATORIO,
  elegirPlantillaGuardada,
  limpiarParametro,
  nombresDePlantilla,
  parametrosDeCita,
} from "@/lib/agenda/plantillas-cita";
import { isoABogotaLocal, textoDeFecha } from "@/lib/agenda/tiempo";
import { enviarMensajesDeCita } from "@/lib/ai/agent";
import { avisarPasoAHumano } from "@/lib/ai/paso-a-humano";
import { rellenarPlantilla } from "@/lib/ai/seguimientos";
import { recordOutboundMessage } from "@/lib/messaging/record";
import { resolveSendAccount } from "@/lib/whatsapp/account";
import { sendInteractiveButtonsMessage, sendTemplateMessage } from "@/lib/whatsapp/graph";
import { isWindowOpen } from "@/lib/whatsapp/message-window";

/**
 * Recordatorio de la cita al cliente (0208): le llega antes de la hora, con
 * botones para confirmar, cambiar o cancelar. Solo para las citas que agendo el
 * agente de IA, con el tiempo que el dueno eligio en ese agente.
 */

type Supabase = ReturnType<typeof createAdminClient>;
export type AccionDeRecordatorio = "confirmar" | "cambiar" | "cancelar";

const MINUTO = 60_000;
/** Si la acaba de agendar, recordarsela a los pocos minutos estorba. */
const MARGEN_RECIEN_AGENDADA = 30;
/** Ya casi empieza: el recordatorio no alcanza a servir. */
const MINUTOS_FINALES = 2;

const [CONFIRMAR, CAMBIAR, CANCELAR] = PLANTILLA_RECORDATORIO.rapidos!;
export const BOTONES: { accion: AccionDeRecordatorio; titulo: string }[] = [
  { accion: "confirmar", titulo: CONFIRMAR },
  { accion: "cambiar", titulo: CAMBIAR },
  { accion: "cancelar", titulo: CANCELAR },
];

const PREFIJO = "recordatorio_cita:";
export const idsDeBotones = (citaId: string) => BOTONES.map((b) => `${PREFIJO}${b.accion}:${citaId}`);

/** El boton del recordatorio que toco el cliente, o null si es de otra cosa. */
export function leerBoton(payload: string | null | undefined): { accion: AccionDeRecordatorio; citaId: string } | null {
  if (!payload?.startsWith(PREFIJO)) return null;
  const [accion, citaId] = payload.slice(PREFIJO.length).split(":");
  const boton = BOTONES.find((b) => b.accion === accion);
  return boton && citaId ? { accion: boton.accion, citaId } : null;
}

/** "esperar" si aun no es hora, "omitir" si ya no tiene sentido, "enviar" si toca ahora. */
export function tocaRecordar(d: { inicio: string; fijada: string; minutos: number; ahoraMs: number }): "esperar" | "enviar" | "omitir" {
  const inicio = Date.parse(d.inicio);
  const hora = inicio - d.minutos * MINUTO;
  if (d.minutos <= 0 || d.ahoraMs > inicio - MINUTOS_FINALES * MINUTO) return "omitir";
  if (Date.parse(d.fijada) > hora - MARGEN_RECIEN_AGENDADA * MINUTO) return "omitir";
  return d.ahoraMs >= hora ? "enviar" : "esperar";
}

/** El nombre con el que agendo ("Servicio · Ana Pérez"); el del perfil de WhatsApp suele ser un apodo. */
export function partesDelTitulo(titulo: string, nombreDelContacto: string | null): { servicio: string; nombre: string | null } {
  const [servicio, ...resto] = titulo.split(" · ");
  const deLaCita = resto.join(" · ").trim();
  const nombre = deLaCita && deLaCita !== "Cliente" && !/^\+?\d+$/.test(deLaCita) ? deLaCita : nombreDelContacto?.trim();
  return { servicio: servicio || "Cita", nombre: nombre?.split(/\s+/)[0] || null };
}

export function textoDeRecordatorio(d: { nombre: string | null; servicio: string; inicioIso: string; meetUrl: string | null; lugar: string }): string {
  return [
    `⏰ Hola${d.nombre ? ` ${d.nombre}` : ""}, te recordamos tu cita:`,
    "",
    `*${d.servicio}*`,
    `🗓️ ${textoDeFecha(d.inicioIso)} (hora de Colombia)`,
    d.meetUrl ? `💻 Reunión por Meet: ${d.meetUrl}` : d.lugar ? `📍 ${d.lugar}` : null,
    "",
    "¿Nos confirmas que vas a asistir?",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

type Agente = {
  workspace_id: string;
  whatsapp_account_id: string | null;
  agent_name: string;
  is_active: boolean;
  agenda_activa: boolean;
  agenda_config: unknown;
};
const CAMPOS_DEL_AGENTE = "workspace_id, whatsapp_account_id, agent_name, is_active, agenda_activa, agenda_config";

/** El agente de la linea o, si no tiene, el general: el mismo que responde en ese chat. */
export function agenteDe<T extends { whatsapp_account_id: string | null }>(agentes: T[], linea: string | null): T | null {
  return agentes.find((a) => linea && a.whatsapp_account_id === linea) ?? agentes.find((a) => !a.whatsapp_account_id) ?? null;
}

type PlantillaGuardada = { meta_template_name: string; status: string; body_text: string | null };

type Cita = {
  id: string;
  workspace_id: string;
  titulo: string;
  inicio: string;
  hora_fijada_el: string;
  meet_url: string | null;
  conversation_id: string;
  conversations: { whatsapp_account_id: string | null } | null;
  contacts: { name: string | null; wa_id: string; bloqueado_el: string | null } | null;
};

/** Cada minuto: envia los recordatorios que ya tocan. */
export async function recordarCitasAClientes(): Promise<void> {
  const supabase = createAdminClient();
  const { data: conAgenda, error: errorDeAgentes } = await supabase.from("ai_agents").select("workspace_id").eq("agenda_activa", true).eq("is_active", true);
  if (errorDeAgentes) throw new Error(errorDeAgentes.message);
  const espacios = [...new Set((conAgenda ?? []).map((a) => a.workspace_id as string))];
  if (espacios.length === 0) return;

  const { data: filas } = await supabase.from("ai_agents").select(CAMPOS_DEL_AGENTE).in("workspace_id", espacios);
  const agentes = (filas ?? []) as Agente[];
  const configs = new Map<Agente, ConfigDeAgenda | null>();
  for (const a of agentes) configs.set(a, a.is_active ? await agendaDelAgente(supabase, a.workspace_id, a) : null);
  const masLargo = Math.max(0, ...[...configs.values()].map((c) => c?.recordatorioMin ?? 0));
  if (masLargo === 0) return;

  const ahora = Date.now();
  const { data: citas, error } = await supabase
    .from("agenda_eventos")
    .select("id, workspace_id, titulo, inicio, hora_fijada_el, meet_url, conversation_id, conversations(whatsapp_account_id), contacts(name, wa_id, bloqueado_el)")
    .in("workspace_id", espacios)
    .eq("origen", "ia")
    .eq("estado", "confirmado")
    .is("recordatorio_cliente_el", null)
    .not("conversation_id", "is", null)
    .gt("inicio", new Date(ahora).toISOString())
    .lte("inicio", new Date(ahora + masLargo * MINUTO).toISOString())
    .order("inicio")
    .limit(1000);
  if (error) throw new Error(error.message);

  for (const cita of (citas ?? []) as unknown as Cita[]) {
    const linea = cita.conversations?.whatsapp_account_id ?? null;
    const agente = agenteDe(agentes.filter((a) => a.workspace_id === cita.workspace_id), linea);
    const config = agente ? configs.get(agente) : null;
    if (!config || !cita.contacts || cita.contacts.bloqueado_el) continue;
    if (tocaRecordar({ inicio: cita.inicio, fijada: cita.hora_fijada_el, minutos: config.recordatorioMin, ahoraMs: ahora }) !== "enviar") continue;
    try {
      await recordar(supabase, cita, config, linea);
    } catch (err) {
      console.error(`recordatorio de cita fallido (workspace=${cita.workspace_id} cita=${cita.id}):`, err instanceof Error ? err.message : err);
      await avisarFallo(supabase, cita);
    }
  }
}

const avisarFallo = (supabase: Supabase, cita: Cita) =>
  avisarCita(
    supabase,
    { workspaceId: cita.workspace_id, conversationId: cita.conversation_id },
    "⚠️ No se pudo enviar el recordatorio de una cita",
    `${cita.titulo} · ${textoDeFecha(cita.inicio)}. Escríbele al cliente para confirmarla.`
  );

async function recordar(supabase: Supabase, cita: Cita, config: ConfigDeAgenda, linea: string | null): Promise<void> {
  const cuenta = await resolveSendAccount(supabase, cita.workspace_id, linea);
  // Sin numero conectado o con el plan vencido no sale nada.
  if (!cuenta) return;
  const contacto = cita.contacts!;
  const { servicio, nombre } = partesDelTitulo(cita.titulo, contacto.name);
  const lugar = config.conMeet ? "" : config.lugar;

  const { data: ultimo } = await supabase
    .from("messages")
    .select("created_at")
    .eq("conversation_id", cita.conversation_id)
    .eq("direction", "in")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const ventanaAbierta = isWindowOpen((ultimo?.created_at as string | undefined) ?? null, Date.now());

  let plantilla: PlantillaGuardada | null = null;
  if (!ventanaAbierta) {
    const { data: deLaLinea } = await supabase.from("whatsapp_accounts").select("waba_id").eq("id", cuenta.id).maybeSingle();
    const { data: filas } = await supabase
      .from("templates")
      .select("meta_template_name, status, body_text")
      .eq("workspace_id", cita.workspace_id)
      .eq("waba_id", deLaLinea?.waba_id ?? "")
      .eq("language", IDIOMA_CITA)
      .in("meta_template_name", nombresDePlantilla(PLANTILLA_RECORDATORIO));
    plantilla = elegirPlantillaGuardada((filas ?? []) as PlantillaGuardada[], PLANTILLA_RECORDATORIO);
    if (plantilla?.status !== "APPROVED") {
      // Meta puede aprobarla en minutos: se espera hasta la mitad del tiempo y ahi se le avisa al equipo.
      const faltan = (Date.parse(cita.inicio) - Date.now()) / MINUTO;
      if (faltan <= config.recordatorioMin / 2 && (await reservar(supabase, cita))) {
        console.error(`recordatorio de cita: la plantilla no está aprobada (workspace=${cita.workspace_id} estado=${plantilla?.status ?? "no existe"})`);
        await avisarFallo(supabase, cita);
      }
      return;
    }
  }

  if (!(await reservar(supabase, cita))) return;

  const ids = idsDeBotones(cita.id);
  let cuerpo: string;
  let enviado: { messages: { id: string }[] };
  if (plantilla) {
    const { data: espacio } = await supabase.from("workspaces").select("name").eq("id", cita.workspace_id).maybeSingle();
    const parametros = [
      ...parametrosDeCita({ contacto: nombre, empresa: (espacio?.name as string | undefined) ?? "", titulo: servicio, inicioIso: cita.inicio }),
      limpiarParametro(cita.meet_url || lugar || "el que ya te compartimos por este chat", 300),
    ];
    cuerpo = rellenarPlantilla(plantilla.body_text, parametros) ?? "";
    enviado = await sendTemplateMessage(
      cuenta.phone_number_id,
      cuenta.access_token,
      contacto.wa_id,
      plantilla.meta_template_name,
      IDIOMA_CITA,
      parametros,
      undefined,
      undefined,
      ids
    );
  } else {
    cuerpo = textoDeRecordatorio({ nombre, servicio, inicioIso: cita.inicio, meetUrl: cita.meet_url, lugar });
    enviado = await sendInteractiveButtonsMessage(
      cuenta.phone_number_id,
      cuenta.access_token,
      contacto.wa_id,
      cuerpo,
      BOTONES.map((b, i) => ({ id: ids[i], title: b.titulo }))
    );
  }
  await recordOutboundMessage(supabase, {
    origen: ORIGEN_AGENDA,
    conversationId: cita.conversation_id,
    messageType: plantilla ? "template" : "text",
    body: cuerpo,
    buttons: BOTONES.map((b, i) => ({ type: "QUICK_REPLY", id: ids[i], title: b.titulo })),
    waMessageId: enviado.messages[0]?.id,
    excludeFromFollowups: true,
  });
}

/** Marca la cita ANTES de enviar (y solo si sigue en pie a esa hora): asi nunca le llega dos veces. */
async function reservar(supabase: Supabase, cita: Cita): Promise<boolean> {
  const { data } = await supabase
    .from("agenda_eventos")
    .update({ recordatorio_cliente_el: new Date().toISOString() })
    .eq("id", cita.id)
    .eq("estado", "confirmado")
    .eq("inicio", cita.inicio)
    .is("recordatorio_cliente_el", null)
    .select("id")
    .maybeSingle();
  return !!data;
}

/**
 * El cliente toco un boton del recordatorio, o un horario de la lista que salio
 * de "Cambiar la cita" (`inicio`). Se resuelve sin IA: ya se sabe que quiere.
 */
export async function responderRecordatorio(
  supabase: Supabase,
  d: { workspaceId: string; conversationId: string; contactId: string; waId: string; accion: AccionDeRecordatorio; citaId: string; inicio?: string }
): Promise<void> {
  const { data: chat } = await supabase.from("conversations").select("whatsapp_account_id").eq("id", d.conversationId).maybeSingle();
  const linea = (chat?.whatsapp_account_id as string | null) ?? null;
  const cuenta = await resolveSendAccount(supabase, d.workspaceId, linea);
  if (!cuenta) return;

  const { data: agentes } = await supabase.from("ai_agents").select(CAMPOS_DEL_AGENTE).eq("workspace_id", d.workspaceId);
  const agente = agenteDe((agentes ?? []) as Agente[], linea);
  const config = agente ? await agendaDelAgente(supabase, d.workspaceId, agente) : null;

  const local = d.inicio ? isoABogotaLocal(d.inicio) : null;
  const orden: OrdenDeCita = {
    accion: d.accion,
    dia: local?.slice(0, 10) ?? null,
    hora: local?.slice(11) ?? null,
    jornada: null,
    opcion: null,
    servicio: null,
    nombre: null,
    correo: null,
    datos: null,
  };
  const resultado = config
    ? await ejecutarOrden(
        supabase,
        { workspaceId: d.workspaceId, contactId: d.contactId, conversationId: d.conversationId, config, nombreAgente: agente!.agent_name, oferta: [], citaId: d.citaId },
        orden
      )
    : // Apagaron las citas despues de enviar el recordatorio: lo atiende una persona.
      { mensajes: [{ texto: "¡Gracias por responder! Una persona del equipo te escribe en un momento por aquí. 🙌" }], pasarAHumano: `tocó "${BOTONES.find((b) => b.accion === d.accion)!.titulo}" en el recordatorio de su cita.` };

  if (resultado.pasarAHumano) {
    await supabase.from("conversations").update({ ai_handoff_requested: true, marcado_no_leido: true }).eq("id", d.conversationId);
    await avisarPasoAHumano(supabase, { workspaceId: d.workspaceId, conversationId: d.conversationId, contactId: d.contactId, motivo: resultado.pasarAHumano });
  }
  await enviarMensajesDeCita(supabase, { conversationId: d.conversationId, cuenta, waId: d.waId, mensajes: resultado.mensajes });
}
