import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * El unico lugar que escribe en `messages`.
 *
 * Antes habia catorce inserciones repartidas en seis archivos, y cada una
 * tenia que acordarse de dos cosas: poner la fila en `messages` y adelantar
 * `conversations.last_message_at`. Ningun disparador mantiene ese campo -- los
 * dos que existen sobre `messages` (`handle_message_for_followups` y
 * `sync_conversation_for_ai_followups`) mantienen `last_message_direction` y
 * el ancla de seguimientos, no la hora del ultimo mensaje.
 *
 * Acordarse catorce veces es acordarse trece. `lib/ai/agent.ts` era el que se
 * olvidaba: insertaba las respuestas del agente de IA sin tocar la
 * conversacion, asi que la bandeja seguia mostrando la hora del mensaje del
 * cliente y no la de la respuesta. Aqui eso ya no puede pasar, porque las dos
 * escrituras son una sola funcion.
 */

/**
 * Tipos que aparecen hoy en la columna `message_type`.
 *
 * Los cinco primeros son los que la aplicacion envia; el resto solo entran por
 * la ingesta de mensajes del cliente. La lista sale de los valores reales en
 * produccion, no de la documentacion de Meta.
 */
export type OutboundMessageType = "text" | "image" | "audio" | "video" | "document" | "sticker" | "template" | "reaction";

export type OutboundMessage = {
  conversationId: string;
  messageType: OutboundMessageType;
  /** Id que devuelve Meta. Ausente si el envio fallo antes de llegar alla. */
  waMessageId?: string | null;
  body?: string | null;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  /** Mensaje al que se responde, cuando es una respuesta citada. */
  contextWaMessageId?: string | null;
  /** Botones de la plantilla, para poder pintarlos luego en el chat. */
  buttons?: unknown | null;
  /** Automatizacion que lo origino, cuando no lo mando una persona. */
  viaAutomationId?: string | null;
  /** Texto que acompaña a un DOCUMENTO (en imagen y video el texto va en `body`). */
  caption?: string | null;
  /**
   * Marca que hay una persona contestando en vivo. Las campañas saltan a un
   * contacto con un `sent_by_support` reciente para no interrumpir una
   * conversacion que alguien esta atendiendo.
   */
  sentBySupport?: boolean;
  /** Deja el mensaje fuera del conteo que dispara los seguimientos. */
  excludeFromFollowups?: boolean;
  status?: "sent" | "failed";
  /** Motivo del fallo, cuando `status` es "failed". */
  errorDetail?: string | null;
  /** Lo escribio la persona desde la app WhatsApp Business del celular (coexistencia). */
  sentFromApp?: boolean;
  /**
   * Lo que envio el mensaje cuando no es una persona: ia, campana, flujo, api o
   * sistema (0165). "agenda": mensajes de citas del agente de IA; su contenido
   * nunca se le manda al proveedor de IA (ver notaParaLaIa). La persona (sent_by_user_id) la pone la base con la sesion.
   */
  origen?: "ia" | "campana" | "flujo" | "api" | "sistema" | "agenda";
  /** Hora real del mensaje, cuando no es "ahora" (p. ej. un eco que Meta avisa despues). */
  createdAt?: string;
};

/**
 * Persiste un mensaje saliente y adelanta la conversacion.
 *
 * Las dos escrituras son independientes entre si, asi que salen en paralelo:
 * ninguna necesita el resultado de la otra.
 *
 * No es una transaccion. PostgREST no expone una sola, y envolverlas exigiria
 * una funcion en la base. Si la actualizacion fallara, quedaria un mensaje
 * guardado con la conversacion sin adelantar -- el mismo estado en el que
 * dejaba las cosas el codigo anterior, y que se corrige con el siguiente
 * mensaje de esa conversacion.
 */
export async function recordOutboundMessage(
  supabase: SupabaseClient,
  message: OutboundMessage
): Promise<{ error: string | null }> {
  const [insercion, actualizacion] = await Promise.all([
    supabase.from("messages").insert({
      conversation_id: message.conversationId,
      direction: "out",
      message_type: message.messageType,
      body: message.body ?? null,
      caption: message.caption ?? null,
      media_url: message.mediaUrl ?? null,
      media_mime_type: message.mediaMimeType ?? null,
      wa_message_id: message.waMessageId ?? null,
      context_wa_message_id: message.contextWaMessageId ?? null,
      buttons: message.buttons ?? null,
      via_automation_id: message.viaAutomationId ?? null,
      sent_by_support: message.sentBySupport ?? false,
      exclude_from_followups: message.excludeFromFollowups ?? false,
      status: message.status ?? "sent",
      error_detail: message.errorDetail ?? null,
      sent_from_app: message.sentFromApp ?? false,
      origen: message.origen ?? null,
      ...(message.createdAt ? { created_at: message.createdAt } : {}),
    }),
    supabase
      .from("conversations")
      .update({ last_message_at: message.createdAt ?? new Date().toISOString() })
      .eq("id", message.conversationId),
  ]);

  return { error: insercion.error?.message ?? actualizacion.error?.message ?? null };
}

/**
 * Tipo del mensaje entrante, tal como lo nombra Meta.
 *
 * Es `string` a proposito. Hoy llegan text, image, audio, video, document,
 * sticker, button, reaction, contacts y unsupported, pero el conjunto lo
 * define Meta y puede crecer sin avisar. La columna es `text` sin
 * restriccion de valores (las que si existen son sobre `direction` y
 * `status`), asi que una union cerrada aqui romperia la compilacion sin
 * proteger nada en la base: guardaria el tipo nuevo igual.
 */
export type InboundMessageType = string;

export type InboundMessage = {
  conversationId: string;
  messageType: InboundMessageType;
  waMessageId: string;
  /** Hora que reporta Meta, no la de recepcion: el webhook puede llegar tarde. */
  createdAt: string;
  body?: string | null;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  contextWaMessageId?: string | null;
  /** Motivo que reporta Meta cuando no entrego el contenido. */
  errorDetail?: string | null;
};

/**
 * Persiste un mensaje entrante.
 *
 * A diferencia de la saliente, esta NO adelanta `conversations`, y no es un
 * olvido. La ingesta crea la conversacion con un upsert que ya fija
 * `last_message_at` con la marca de Meta, y ese upsert tiene que ir antes
 * porque de el sale el `conversation_id`. Adelantarla otra vez aqui la
 * pisaria con la hora de recepcion, que no es la misma cuando el webhook
 * llega tarde.
 */
export async function recordInboundMessage(
  supabase: SupabaseClient,
  message: InboundMessage
): Promise<{ error: string | null }> {
  const { error } = await supabase.from("messages").insert({
    conversation_id: message.conversationId,
    direction: "in",
    message_type: message.messageType,
    body: message.body ?? null,
    media_url: message.mediaUrl ?? null,
    media_mime_type: message.mediaMimeType ?? null,
    wa_message_id: message.waMessageId,
    context_wa_message_id: message.contextWaMessageId ?? null,
    error_detail: message.errorDetail ?? null,
    status: "delivered",
    created_at: message.createdAt,
  });
  return { error: error?.message ?? null };
}
