import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sendTextMessage,
  sendMediaMessage,
  sendTemplateMessage,
  sendInteractiveButtonsMessage,
  sendInteractiveCtaUrlMessage,
  uploadMedia,
} from "@/lib/whatsapp/graph";
import { maybeTrackPurchaseFromTag } from "@/lib/meta/conversions";
import {
  substituteContactVariables,
  buildTemplateSendParams,
  motivoDeNoEnviar,
} from "@/lib/whatsapp/variables";
import type { VariableDePlantilla } from "@/lib/contactos/variables";
import { resolveSendAccount } from "@/lib/whatsapp/account";
import { abrirConversacion } from "@/lib/whatsapp/conversacion";
import { recordOutboundMessage } from "@/lib/messaging/record";
import { contactoEnFlujo } from "@/lib/flujos/motor";
import { nombreDeDocumento } from "@/lib/whatsapp/nombre-archivo";

export type Automation = {
  id: string;
  workspace_id: string;
};

// A "wait_for_reply" step gives up and continues the sequence on its own if
// the contact hasn't answered within this long.
const WAIT_FOR_REPLY_TIMEOUT_SECONDS = 5 * 60;

export type AutomationAction = {
  position: number;
  action_type: string;
  message_body: string | null;
  tag_id: string | null;
  media_url: string | null;
  media_filename: string | null;
  template_id: string | null;
  quick_reply_id: string | null;
  delay_seconds: number;
  target_agent_id: string | null;
  agent_distribution: { agent_id: string; percent: number }[] | null;
  buttons:
    | ({ type: "QUICK_REPLY"; id: string; title: string } | { type: "URL"; title: string; url: string })[]
    | null;
  templates: {
    meta_template_name: string;
    language: string;
    body_text: string | null;
    header_format: "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | null;
    header_media_url: string | null;
    variable_count?: number;
    /** Con que se rellena cada {{n}} al enviar. Ver lib/contactos/variables. */
    variables_origen?: VariableDePlantilla[] | null;
    buttons?: { type: "URL" | "QUICK_REPLY"; text: string; url?: string }[] | null;
  } | null;
};

// Picks one agent from a weighted list (weights don't need to sum to 100 —
// they're treated as relative shares of whatever total they add up to).
function pickWeightedAgent(distribution: { agent_id: string; percent: number }[]): string | null {
  const total = distribution.reduce((sum, d) => sum + Math.max(0, d.percent), 0);
  if (total <= 0) return null;

  let roll = Math.random() * total;
  for (const entry of distribution) {
    roll -= Math.max(0, entry.percent);
    if (roll <= 0) return entry.agent_id;
  }
  return distribution[distribution.length - 1].agent_id;
}

/**
 * Quien sigue en el equipo del espacio. Si un asesor se borra, su id queda
 * guardado en el reparto de la automatizacion: sin este filtro su porcentaje
 * le tocaba a alguien que ya no existe y el chat quedaba sin asignar (caso
 * El bodegon de lo importado, 2026-12-09). Null si no se pudo leer: entonces
 * no se filtra, para no frenar el reparto por un fallo de lectura.
 */
async function miembrosDelEspacio(supabase: SupabaseClient, workspaceId: string): Promise<Set<string> | null> {
  const { data, error } = await supabase.from("workspace_members").select("user_id").eq("workspace_id", workspaceId);
  if (error || !data?.length) return null;
  return new Set(data.map((m: { user_id: string }) => m.user_id));
}

/** El reparto sin los asesores que ya no estan: su parte se reparte entre los demas. */
export function soloMiembros<T extends { agent_id: string }>(reparto: T[], miembros: Set<string> | null): T[] {
  if (!miembros) return reparto;
  return reparto.filter((d) => miembros.has(d.agent_id));
}

const mediaActionType: Record<string, "image" | "video" | "audio" | "document"> = {
  send_image: "image",
  send_video: "video",
  send_audio: "audio",
  send_document: "document",
};

// Una conversacion por contacto por linea (migracion 0108): se reutiliza el
// hilo mas reciente del contacto (responderle por donde escribio) o se crea
// con la linea por defecto del espacio.
async function getOrCreateConversation(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string
): Promise<string | null> {
  const conversacion = await abrirConversacion(supabase, workspaceId, contactId);
  return conversacion?.id ?? null;
}

/**
 * Solo un uuid puede quedar en `messages.via_automation_id`. Los Flujos ejecutan
 * acciones con un id de mentira ("flujo"): en la columna uuid ese texto hace
 * fallar el insert, y el mensaje salia a WhatsApp pero no quedaba en el chat.
 */
export function idParaElChat(id: string): string | null {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

export async function executeAction(
  supabase: SupabaseClient,
  automation: Automation,
  contactId: string,
  action: AutomationAction,
  depth = 0
) {
  // send_quick_reply recurses back into this function to run the quick
  // reply's own actions — a hard depth cap is just a safety net in case a
  // quick reply is ever made to reference itself (the UI doesn't expose
  // that option, but nothing stops a direct DB edit from creating one).
  if (depth > 3) return;

  if (action.action_type === "send_quick_reply" && action.quick_reply_id) {
    await ejecutarRespuestaRapida(supabase, { id: action.quick_reply_id, workspace_id: automation.workspace_id }, contactId, { depth });
    return;
  }

  if (action.action_type === "add_tag" && action.tag_id) {
    // Errors here used to be swallowed silently — the caller (runFrom /
    // runActionsForAutomation) would still log "completed" in
    // automation_runs even if this insert failed, with no way to tell an
    // actually-broken tag apart from one that just genuinely didn't apply.
    // Throwing surfaces it as a "failed" run with a real error_message.
    const { error } = await supabase
      .from("contact_tags")
      .upsert({ contact_id: contactId, tag_id: action.tag_id });
    if (error) throw new Error(`No se pudo aplicar la etiqueta: ${error.message}`);
    await maybeTrackPurchaseFromTag(supabase, automation.workspace_id, contactId, action.tag_id);
    return;
  }

  // Quitar la etiqueta. Antes el motor no conocia este tipo: lo dejaba pasar sin
  // hacer nada, y el bloque "Quitar etiqueta" de los flujos nunca quitaba ninguna.
  // Si el contacto no la tenia, borrar no cambia nada (no es un error).
  if (action.action_type === "remove_tag" && action.tag_id) {
    const { error } = await supabase
      .from("contact_tags")
      .delete()
      .eq("contact_id", contactId)
      .eq("tag_id", action.tag_id);
    if (error) throw new Error(`No se pudo quitar la etiqueta: ${error.message}`);
    return;
  }

  if (action.action_type === "assign_agent" && action.target_agent_id) {
    // Asesor borrado: no se asigna a un fantasma (el chat sigue disponible para todos).
    const miembros = await miembrosDelEspacio(supabase, automation.workspace_id);
    if (miembros && !miembros.has(action.target_agent_id)) return;
    const conversationId = await getOrCreateConversation(supabase, automation.workspace_id, contactId);
    if (conversationId) {
      await supabase
        .from("conversations")
        .update({ assigned_agent_id: action.target_agent_id })
        .eq("id", conversationId)
        // El chat que ya tiene asesor se queda con el para siempre (10 dic 2026):
        // si el cliente vuelve a escribir "hola" o el flujo se activa otra vez, no
        // se pasa a otro. Solo una persona lo cambia a mano, y queda en el
        // historial del chat (migracion 0203).
        .is("assigned_agent_id", null)
        // Chat de un cliente vendido: queda con su vendedor (migracion 0158).
        .is("vendedor_id", null);
    }
    return;
  }

  if (action.action_type === "assign_agent_random" && action.agent_distribution?.length) {
    const miembros = await miembrosDelEspacio(supabase, automation.workspace_id);
    const chosenAgentId = pickWeightedAgent(soloMiembros(action.agent_distribution, miembros));
    if (!chosenAgentId) return;
    const conversationId = await getOrCreateConversation(supabase, automation.workspace_id, contactId);
    if (conversationId) {
      await supabase
        .from("conversations")
        .update({ assigned_agent_id: chosenAgentId })
        .eq("id", conversationId)
        // Mismo criterio: el reparto solo toca chats sin asesor.
        .is("assigned_agent_id", null)
        .is("vendedor_id", null);
    }
    return;
  }

  const mediaType = mediaActionType[action.action_type];
  const isMessageAction =
    action.action_type === "send_message" || mediaType || action.action_type === "send_template";
  if (!isMessageAction) return;

  const { data: contact } = await supabase
    .from("contacts")
    // Las columnas propias van aqui: sin ellas la plantilla sale con el
    // parametro en blanco y Meta rechaza el mensaje entero (131008).
    .select("wa_id, name, variable2, variable3, variable4")
    .eq("id", contactId)
    .single();

  const conversationId = await getOrCreateConversation(supabase, automation.workspace_id, contactId);

  const { data: conversationRow } = conversationId
    ? await supabase.from("conversations").select("whatsapp_account_id").eq("id", conversationId).maybeSingle()
    : { data: null };

  const account = await resolveSendAccount(
    supabase,
    automation.workspace_id,
    conversationRow?.whatsapp_account_id
  );

  if (!contact || !account) return;

  if (action.action_type === "send_message" && action.message_body) {
    const body = substituteContactVariables(action.message_body, contact);
    const urlButton = action.buttons?.find((b) => b.type === "URL");
    const quickReplyButtons = action.buttons?.filter(
      (b): b is { type: "QUICK_REPLY"; id: string; title: string } => b.type === "QUICK_REPLY"
    );

    const result = urlButton
      ? await sendInteractiveCtaUrlMessage(
          account.phone_number_id,
          account.access_token,
          contact.wa_id,
          body,
          urlButton.title,
          urlButton.url
        )
      : quickReplyButtons && quickReplyButtons.length > 0
        ? await sendInteractiveButtonsMessage(
            account.phone_number_id,
            account.access_token,
            contact.wa_id,
            body,
            quickReplyButtons
          )
        : await sendTextMessage(account.phone_number_id, account.access_token, contact.wa_id, body);

    if (conversationId) {
      await recordOutboundMessage(supabase, {
        conversationId,
        messageType: "text",
        body,
        buttons: urlButton ? [urlButton] : quickReplyButtons && quickReplyButtons.length > 0 ? quickReplyButtons : null,
        waMessageId: result.messages[0]?.id,
        viaAutomationId: idParaElChat(automation.id),
      });
    }
  }

  if (mediaType && action.media_url) {
    // Sending by { link } makes Meta fetch the file over HTTP itself — any
    // blip on that fetch (confirmed in production for campaigns: a burst of
    // "DNS resolution timed out" failures under load, not a real DNS
    // outage) fails the send outright, and for audio specifically it can
    // even show "delivered" while leaving an unplayable voice note. Upload
    // once and send by { id } instead whenever possible; only fall back to
    // { link } if the upload itself fails.
    let source: { id: string } | { link: string } = { link: action.media_url };
    try {
      const fileRes = await fetch(action.media_url);
      if (!fileRes.ok) throw new Error(`descarga falló (${fileRes.status})`);
      const buffer = Buffer.from(await fileRes.arrayBuffer());
      const mimeType = mediaType === "audio" ? "audio/ogg" : fileRes.headers.get("content-type") ?? "application/octet-stream";
      const mediaId = await uploadMedia(
        account.phone_number_id,
        account.access_token,
        buffer,
        mimeType,
        nombreDeDocumento(action.media_filename, action.media_url) ?? "archivo"
      );
      source = { id: mediaId };
    } catch (err) {
      console.error("media pre-upload failed, falling back to link:", err);
    }

    const result = await sendMediaMessage(
      account.phone_number_id,
      account.access_token,
      contact.wa_id,
      mediaType,
      source,
      nombreDeDocumento(action.media_filename, action.media_url),
      mediaType !== "audio" ? action.message_body ?? undefined : undefined
    );

    if (conversationId) {
      await recordOutboundMessage(supabase, {
        conversationId,
        messageType: mediaType,
        body: mediaType === "document" ? nombreDeDocumento(action.media_filename, action.media_url) ?? null : action.message_body,
        mediaUrl: action.media_url,
        waMessageId: result.messages[0]?.id,
        viaAutomationId: idParaElChat(automation.id),
      });
    }
  }

  if (action.action_type === "send_template" && action.template_id && action.templates) {
    const headerFormat = action.templates.header_format;
    const headerMedia =
      headerFormat && headerFormat !== "TEXT" && action.templates.header_media_url
        ? {
            type: headerFormat.toLowerCase() as "image" | "video" | "document",
            link: action.templates.header_media_url,
          }
        : undefined;

    const params = buildTemplateSendParams(action.templates, contact);
    // Al contacto le falta un dato de la plantilla. No se le manda a medias:
    // Meta rechazaria el mensaje y quedaria como un fallo sin explicacion.
    if (motivoDeNoEnviar(params)) return;

    const { bodyParams, buttonUrlParam } = params;
    const result = await sendTemplateMessage(
      account.phone_number_id,
      account.access_token,
      contact.wa_id,
      action.templates.meta_template_name,
      action.templates.language,
      bodyParams,
      headerMedia,
      buttonUrlParam
    );

    if (conversationId) {
      await recordOutboundMessage(supabase, {
        conversationId,
        messageType: headerMedia ? headerMedia.type : "template",
        body: action.templates.body_text || `[Plantilla: ${action.templates.meta_template_name}]`,
        mediaUrl: headerMedia?.link ?? null,
        waMessageId: result.messages[0]?.id,
        viaAutomationId: idParaElChat(automation.id),
      });
    }
  }

}

/**
 * Que de una respuesta rapida sale ahora y que queda para despues.
 *
 * La espera de cada mensaje es "esperar N segundos ANTES de enviarlo" (asi lo
 * dice el formulario). Al encontrar un mensaje con espera se corta: ese y los
 * que le siguen quedan para cuando se cumpla. Al retomar (`desde`), el mensaje
 * por el que se retoma sale de inmediato porque su espera ya paso.
 */
export function planificarRespuestaRapida<T extends { position: number; delay_seconds: number }>(
  acciones: T[],
  desde?: number
): { ahora: T[]; despues: { position: number; esperaSegundos: number } | null } {
  let inicio = 0;
  const ahora: T[] = [];
  if (desde !== undefined) {
    inicio = acciones.findIndex((a) => a.position === desde);
    if (inicio === -1) return { ahora, despues: null };
    ahora.push(acciones[inicio]);
    inicio += 1;
  }
  for (let i = inicio; i < acciones.length; i++) {
    const a = acciones[i];
    if (a.delay_seconds > 0) return { ahora, despues: { position: a.position, esperaSegundos: a.delay_seconds } };
    ahora.push(a);
  }
  return { ahora, despues: null };
}

/**
 * Envia una respuesta rapida respetando la espera de cada mensaje. Lo que no
 * toca todavia se guarda en respuesta_rapida_pendientes y lo retoma el trabajo
 * de fondo (processDueQuickReplyRuns). Lo usan el clic desde el chat, las
 * automatizaciones y los seguimientos.
 */
export async function ejecutarRespuestaRapida(
  supabase: SupabaseClient,
  quickReply: { id: string; workspace_id: string },
  contactId: string,
  opciones: { desde?: number; depth?: number } = {}
): Promise<{ programada: boolean }> {
  const { data } = await supabase
    .from("quick_reply_actions")
    .select(
      "position, action_type, message_body, tag_id, media_url, media_filename, template_id, delay_seconds, buttons, templates(meta_template_name, language, body_text, header_format, header_media_url, variable_count, variables_origen, buttons)"
    )
    .eq("quick_reply_id", quickReply.id)
    .order("position");

  const acciones: AutomationAction[] = (data ?? []).map((a) => ({
    ...a,
    quick_reply_id: null,
    delay_seconds: a.delay_seconds ?? 0,
    target_agent_id: null,
    agent_distribution: null,
    templates: a.templates as unknown as AutomationAction["templates"],
  }));

  const { ahora, despues } = planificarRespuestaRapida(acciones, opciones.desde);

  for (const accion of ahora) {
    await executeAction(supabase, quickReply, contactId, accion, (opciones.depth ?? 0) + 1);
  }

  if (despues) {
    const { error } = await supabase.from("respuesta_rapida_pendientes").insert({
      workspace_id: quickReply.workspace_id,
      quick_reply_id: quickReply.id,
      contact_id: contactId,
      next_position: despues.position,
      run_at: new Date(Date.now() + despues.esperaSegundos * 1000).toISOString(),
    });
    if (error) throw new Error(`No se pudo programar el resto de la respuesta rápida: ${error.message}`);
  }

  return { programada: despues !== null };
}

async function fetchActions(
  supabase: SupabaseClient,
  automationId: string
): Promise<AutomationAction[]> {
  const { data } = await supabase
    .from("automation_actions")
    .select(
      "position, action_type, message_body, tag_id, media_url, media_filename, template_id, quick_reply_id, delay_seconds, target_agent_id, agent_distribution, buttons, templates(meta_template_name, language, body_text, header_format, header_media_url, variable_count, variables_origen, buttons)"
    )
    .eq("automation_id", automationId)
    .order("position");
  return (data ?? []) as unknown as AutomationAction[];
}

// Runs actions in order starting at `fromIndex`. As soon as it hits an
// action with a delay, it schedules a pending run for that same action and
// stops — the in-process poller (see scheduler.ts) picks it back up once due,
// so a webhook/tag-assignment request never blocks waiting on a real sleep.
async function runFrom(
  supabase: SupabaseClient,
  automation: Automation,
  contactId: string,
  actions: AutomationAction[],
  fromIndex: number
) {
  for (let i = fromIndex; i < actions.length; i++) {
    const action = actions[i];

    // Pure gate — sends nothing itself, just pauses the sequence here until
    // the contact replies (see resumeAutomationAfterReply, called from
    // ingest.ts on the next inbound message) OR WAIT_FOR_REPLY_TIMEOUT_SECONDS
    // passes with no reply, in which case the scheduler (scheduler.ts) fires
    // it as a normal timed step instead — whichever happens first wins, and
    // cancels the other (see resumePendingReplyWaits and scheduler.ts).
    if (action.action_type === "wait_for_reply") {
      const nextAction = actions[i + 1];
      if (nextAction) {
        await supabase.from("automation_reply_waits").upsert({
          workspace_id: automation.workspace_id,
          automation_id: automation.id,
          contact_id: contactId,
          next_position: nextAction.position,
        });
        await supabase.from("automation_pending_runs").insert({
          workspace_id: automation.workspace_id,
          automation_id: automation.id,
          contact_id: contactId,
          next_position: nextAction.position,
          run_at: new Date(Date.now() + WAIT_FOR_REPLY_TIMEOUT_SECONDS * 1000).toISOString(),
        });
      }
      return;
    }

    if (action.delay_seconds > 0) {
      const runAt = new Date(Date.now() + action.delay_seconds * 1000).toISOString();
      await supabase.from("automation_pending_runs").insert({
        workspace_id: automation.workspace_id,
        automation_id: automation.id,
        contact_id: contactId,
        next_position: action.position,
        run_at: runAt,
      });
      return;
    }

    await executeAction(supabase, automation, contactId, action);
  }
}

// Called from ingest.ts when an inbound message arrives and this contact has
// a sequence paused at a wait_for_reply step — jumps straight to the next
// position (the wait step itself has nothing to execute) and continues the
// chain from there via runFrom, same as any other resume path.
export async function resumeAutomationAfterReply(
  supabase: SupabaseClient,
  automation: Automation,
  contactId: string,
  nextPosition: number
) {
  try {
    const actions = await fetchActions(supabase, automation.id);
    const startIndex = actions.findIndex((a) => a.position === nextPosition);
    if (startIndex === -1) return;

    await runFrom(supabase, automation, contactId, actions, startIndex);

    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "completed",
    });
  } catch (err) {
    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "failed",
      error_message: err instanceof Error ? err.message : "Error desconocido.",
    });
  }
}

export async function runActionsForAutomation(
  supabase: SupabaseClient,
  automation: Automation,
  contactId: string
) {
  try {
    const actions = await fetchActions(supabase, automation.id);
    await runFrom(supabase, automation, contactId, actions, 0);

    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "completed",
    });
  } catch (err) {
    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "failed",
      error_message: err instanceof Error ? err.message : "Error desconocido.",
    });
  }
}

// Called by the scheduler poller to resume a delayed action once it's due.
export async function resumeAutomationRun(
  supabase: SupabaseClient,
  automation: Automation,
  contactId: string,
  fromPosition: number,
  opciones: { saltarPaso?: boolean } = {}
) {
  try {
    const actions = await fetchActions(supabase, automation.id);
    const startIndex = actions.findIndex((a) => a.position === fromPosition);
    if (startIndex === -1) return;

    // The due action's own delay has already elapsed — run it now, then
    // continue in order (delay_seconds is "wait before this action").
    // saltarPaso: el paso ya no se puede enviar (un texto que el horario de
    // silencio dejo fuera de la ventana de 24 h); se omite y la secuencia
    // sigue con el siguiente, contando su espera desde ahora.
    if (!opciones.saltarPaso) {
      await executeAction(supabase, automation, contactId, actions[startIndex]);
    }
    await runFrom(supabase, automation, contactId, actions, startIndex + 1);

    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "completed",
    });
  } catch (err) {
    await supabase.from("automation_runs").insert({
      automation_id: automation.id,
      contact_id: contactId,
      status: "failed",
      error_message: err instanceof Error ? err.message : "Error desconocido.",
    });
  }
}

// Regla por linea (migracion 0109): sin linea en la regla aplica a todas;
// con linea, solo si el mensaje entro por ella.
function deLaLinea<T extends { whatsapp_account_id?: string | null }>(
  automations: T[] | null,
  whatsappAccountId: string | null | undefined
): T[] {
  // Sin dato de linea (llamadas antiguas), no se filtra.
  if (whatsappAccountId === undefined) return automations ?? [];
  return (automations ?? []).filter((a) => !a.whatsapp_account_id || a.whatsapp_account_id === whatsappAccountId);
}

/** Linea del hilo mas reciente del contacto (para reglas por etiqueta, que no traen mensaje). */
async function lineaDelContacto(supabase: SupabaseClient, workspaceId: string, contactId: string): Promise<string | null> {
  const { data } = await supabase
    .from("conversations")
    .select("whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return data?.whatsapp_account_id ?? null;
}

export async function runTagAddedAutomations(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  tagId: string
) {
  // Aqui la marca "excluye seguimientos" NO frena: si alguien configuro que
  // esta etiqueta dispare esta automatizacion, es que la quiere. Ver la nota
  // en isContactExcludedFromAutomations.
  if (await isContactExcludedFromAutomations(supabase, contactId, { ignorarEtiquetaQueExcluye: true })) {
    return;
  }

  const { data: todas } = await supabase
    .from("automations")
    .select("id, workspace_id, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", "tag_added")
    // Una automatizacion puede escuchar varias etiquetas: arranca con
    // cualquiera de ellas. `contains` es la busqueda en el arreglo, con el
    // indice GIN de la migracion 0128 detras.
    .contains("trigger_tag_ids", [tagId])
    .eq("is_active", true);
  // Sin mensaje que diga por donde entro, cuenta la linea del hilo mas reciente.
  const conLinea = (todas ?? []).some((a) => a.whatsapp_account_id);
  const automations = conLinea ? deLaLinea(todas, await lineaDelContacto(supabase, workspaceId, contactId)) : todas;

  for (const automation of automations ?? []) {
    await runActionsForAutomation(supabase, automation, contactId);
  }
}

// Shared exclusion check for every automation trigger type (tag_added,
// keyword, and no_reply follow-ups) — a contact tagged "excludes_followups"
// (e.g. "Ya compró", "No interesados") never gets another automation step,
// regardless of what triggers it. Re-checked right before a deferred
// follow-up step fires too, since the tag may have been added mid-wait.
export async function isContactExcludedFromAutomations(
  supabase: SupabaseClient,
  contactId: string,
  opciones: {
    /**
     * Ignorar la marca "excluye seguimientos" de las etiquetas.
     *
     * Solo lo usa el disparador por etiqueta, y por un caso real: una
     * automatizacion "UpSell" que arranca con la etiqueta "Plan Anual", y esa
     * misma etiqueta tiene puesta la marca -- razonable, un cliente que ya
     * compro no debe recibir seguimientos. El resultado era una
     * automatizacion que no podia dispararse NUNCA y sin decir por que.
     *
     * Poner una etiqueta es una accion deliberada de alguien del equipo, y
     * configurar que esa etiqueta dispare algo es otra. Esa intencion pesa
     * mas que una marca pensada para frenar seguimientos automaticos. Lo
     * demas --bloqueado, sin marketing, dentro de un flujo-- sigue frenando.
     */
    ignorarEtiquetaQueExcluye?: boolean;
  } = {}
): Promise<boolean> {
  // Puede tener un hilo por linea (migracion 0108): basta con que uno
  // tenga los seguimientos apagados.
  const { data: conversations } = await supabase
    .from("conversations")
    .select("followups_enabled")
    .eq("contact_id", contactId);
  if ((conversations ?? []).some((c) => c.followups_enabled === false)) return true;

  const { data: contact } = await supabase
    .from("contacts")
    .select("likely_blocked, marketing_opt_out_at, bloqueado_el")
    .eq("id", contactId)
    .maybeSingle();
  if (contact?.likely_blocked) return true;
  // Lo bloqueamos nosotros: WhatsApp no le entrega nada, asi que mandarle es
  // gastar cupo para que Meta lo rechace.
  if (contact?.bloqueado_el) return true;
  // Pidio no recibir marketing (131050): Meta no entrega nada que no sea
  // respuesta a un mensaje suyo, y cada intento pesa contra la calidad.
  if (contact?.marketing_opt_out_at) return true;
  // Dentro de un flujo manda el flujo: dos sistemas contestando a la vez le
  // dejan al cliente una conversacion cruzada.
  if (await contactoEnFlujo(supabase as never, contactId)) return true;

  if (opciones.ignorarEtiquetaQueExcluye) return false;

  // "No interesado" en Leads (0176) pesa como la etiqueta "NO interesados": ni IA
  // ni seguimientos. Vuelve solo cuando el cliente muestra interes.
  const { data: lead } = await supabase.from("lead_etapas").select("etapa").eq("contact_id", contactId).maybeSingle();
  if (lead?.etapa === "no_interesado") return true;

  const { data: tags } = await supabase
    .from("contact_tags")
    .select("tags(excludes_followups)")
    .eq("contact_id", contactId);

  return (tags ?? []).some(
    (t) => (t.tags as unknown as { excludes_followups: boolean } | null)?.excludes_followups
  );
}

// Kept as an alias — the scheduler only deals with no_reply follow-up runs,
// so the old, narrower name still reads correctly there.
export const isContactExcludedFromFollowups = isContactExcludedFromAutomations;

// Returns whether any keyword automation actually matched and ran — the AI
// sales agent skips replying when one did, so the customer doesn't get two
// answers to the same message.
export async function runKeywordAutomations(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  messageBody: string,
  whatsappAccountId?: string | null
): Promise<boolean> {
  if (await isContactExcludedFromAutomations(supabase, contactId)) return false;

  const { data: todas } = await supabase
    .from("automations")
    .select("id, workspace_id, trigger_keyword, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", "keyword")
    .eq("is_active", true);
  const automations = deLaLinea(todas, whatsappAccountId);

  const lowerBody = messageBody.toLowerCase();
  // trigger_keyword can hold several keywords separated by commas (e.g.
  // "hola, saludos, buenos días") — matches if the message contains ANY one
  // of them, not just the whole string verbatim.
  const candidates = (automations ?? []).filter((a) => {
    if (!a.trigger_keyword) return false;
    const keywords: string[] = a.trigger_keyword
      .split(",")
      .map((k: string) => k.trim().toLowerCase())
      .filter((k: string) => k.length > 0);
    return keywords.some((k: string) => lowerBody.includes(k));
  });
  if (candidates.length === 0) return false;

  // A keyword flow (e.g. "hola") runs once per contact, ever — otherwise a
  // customer who greets you daily retriggers the whole welcome sequence
  // every single time. Claim each candidate via automation_starts before
  // running it; on conflict (already started) it's skipped.
  const { data: claimed } = await supabase
    .from("automation_starts")
    .upsert(
      candidates.map((a) => ({ automation_id: a.id, contact_id: contactId })),
      { onConflict: "automation_id,contact_id", ignoreDuplicates: true }
    )
    .select("automation_id");
  const claimedIds = new Set((claimed ?? []).map((c) => c.automation_id));

  const leResponde = await automatizacionesQueResponden(supabase, candidates.map((a) => a.id));
  let matched = false;
  for (const automation of candidates) {
    if (!claimedIds.has(automation.id)) continue;
    if (leResponde.has(automation.id)) matched = true;
    await runActionsForAutomation(supabase, automation, contactId);
  }

  return matched;
}

// Fires on ANY inbound message from the contact, no keyword needed — a
// catch-all "whatever they write" welcome/handoff trigger. Once per
// contact, ever (same automation_starts claim as tag/keyword/button_tap).
/**
 * Cuales de estas automatizaciones le responden algo al cliente. Las que solo
 * ordenan el chat (poner o quitar etiquetas, asignar asesor) no cuentan: el
 * 4 nov 2026, en Mazzari, "Etiqueta: Nuevo (primer mensaje)" dejaba sin respuesta
 * de la IA el primer mensaje de cada cliente, porque el aviso de "ya hubo
 * automatizacion" le decia a la IA que no contestara.
 */
const ACCIONES_SILENCIOSAS = new Set(["add_tag", "remove_tag", "assign_agent", "assign_agent_random"]);

async function automatizacionesQueResponden(supabase: SupabaseClient, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data } = await supabase.from("automation_actions").select("automation_id, action_type").in("automation_id", ids);
  return new Set((data ?? []).filter((a) => !ACCIONES_SILENCIOSAS.has(a.action_type as string)).map((a) => a.automation_id as string));
}

export async function runAnyMessageAutomations(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  whatsappAccountId?: string | null
): Promise<boolean> {
  if (await isContactExcludedFromAutomations(supabase, contactId)) return false;

  const { data: todas } = await supabase
    .from("automations")
    .select("id, workspace_id, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", "any_message")
    .eq("is_active", true);
  const automations = deLaLinea(todas, whatsappAccountId);
  if (!automations || automations.length === 0) return false;

  const { data: claimed } = await supabase
    .from("automation_starts")
    .upsert(
      automations.map((a) => ({ automation_id: a.id, contact_id: contactId })),
      { onConflict: "automation_id,contact_id", ignoreDuplicates: true }
    )
    .select("automation_id");
  const claimedIds = new Set((claimed ?? []).map((c) => c.automation_id));

  const leResponde = await automatizacionesQueResponden(supabase, automations.map((a) => a.id));
  let matched = false;
  for (const automation of automations) {
    if (!claimedIds.has(automation.id)) continue;
    if (leResponde.has(automation.id)) matched = true;
    await runActionsForAutomation(supabase, automation, contactId);
  }
  return matched;
}

// Fires on the contact's FIRST message of the current calendar day — unlike
// every other trigger this repeats daily instead of once-per-contact-ever,
// so it claims via a separate, date-scoped table (automation_daily_starts).
export async function runFirstMessageOfDayAutomations(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  whatsappAccountId?: string | null
): Promise<boolean> {
  if (await isContactExcludedFromAutomations(supabase, contactId)) return false;

  const { data: todas } = await supabase
    .from("automations")
    .select("id, workspace_id, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", "first_message_of_day")
    .eq("is_active", true);
  const automations = deLaLinea(todas, whatsappAccountId);
  if (!automations || automations.length === 0) return false;

  const today = new Date().toISOString().slice(0, 10);
  const { data: claimed } = await supabase
    .from("automation_daily_starts")
    .upsert(
      automations.map((a) => ({ automation_id: a.id, contact_id: contactId, started_on: today })),
      { onConflict: "automation_id,contact_id,started_on", ignoreDuplicates: true }
    )
    .select("automation_id");
  const claimedIds = new Set((claimed ?? []).map((c) => c.automation_id));

  const leResponde = await automatizacionesQueResponden(supabase, automations.map((a) => a.id));
  let matched = false;
  for (const automation of automations) {
    if (!claimedIds.has(automation.id)) continue;
    if (leResponde.has(automation.id)) matched = true;
    await runActionsForAutomation(supabase, automation, contactId);
  }
  return matched;
}

// Fires when a contact taps a button (template Quick Reply or a session
// interactive button) whose id/payload exactly matches an automation's
// configured trigger_keyword — exact match, unlike runKeywordAutomations'
// substring match, since a button payload is an identifier, not free text a
// customer typed. Same once-per-contact claim via automation_starts.
export async function runButtonTapAutomations(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  buttonPayload: string,
  whatsappAccountId?: string | null
): Promise<boolean> {
  if (await isContactExcludedFromAutomations(supabase, contactId)) return false;

  const { data: todas } = await supabase
    .from("automations")
    .select("id, workspace_id, trigger_keyword, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("trigger_type", "button_tap")
    .eq("is_active", true);
  const automations = deLaLinea(todas, whatsappAccountId);

  const candidates = (automations ?? []).filter((a) => a.trigger_keyword === buttonPayload);
  if (candidates.length === 0) return false;

  const { data: claimed } = await supabase
    .from("automation_starts")
    .upsert(
      candidates.map((a) => ({ automation_id: a.id, contact_id: contactId })),
      { onConflict: "automation_id,contact_id", ignoreDuplicates: true }
    )
    .select("automation_id");
  const claimedIds = new Set((claimed ?? []).map((c) => c.automation_id));

  let matched = false;
  for (const automation of candidates) {
    if (!claimedIds.has(automation.id)) continue;
    matched = true;
    await runActionsForAutomation(supabase, automation, contactId);
  }

  return matched;
}

// Any automation currently paused at a "wait_for_reply" step for this
// contact resumes on their next inbound message — the reply itself is
// just the signal to continue, its content isn't inspected or stored.
// Claimed (deleted) before resuming, same pattern as the other triggers,
// so a duplicate webhook delivery can't resume the same wait twice.
export async function resumePendingReplyWaits(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string
): Promise<boolean> {
  const { data: waits } = await supabase
    .from("automation_reply_waits")
    .select("automation_id, next_position")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId);
  if (!waits || waits.length === 0) return false;

  let resumed = false;
  for (const wait of waits) {
    const { error: claimError } = await supabase
      .from("automation_reply_waits")
      .delete()
      .eq("automation_id", wait.automation_id)
      .eq("contact_id", contactId);
    if (claimError) continue;

    // The reply beat the WAIT_FOR_REPLY_TIMEOUT_SECONDS fallback — cancel it
    // so it doesn't ALSO fire this same step again once its run_at is due.
    await supabase
      .from("automation_pending_runs")
      .delete()
      .eq("automation_id", wait.automation_id)
      .eq("contact_id", contactId)
      .eq("next_position", wait.next_position);

    resumed = true;
    await resumeAutomationAfterReply(
      supabase,
      { id: wait.automation_id, workspace_id: workspaceId },
      contactId,
      wait.next_position
    );
  }
  return resumed;
}
