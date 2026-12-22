import { conexionDeIa, vendedorAtiende, vendedorDelEspacio } from "@/lib/ai/vendedor";
import { leerImagenEntrante, responderImagenCuandoSeLea } from "@/lib/ai/imagenes";
import { createAdminClient } from "@/lib/supabase/admin";
import { esContactoSinNumero, usuarioDeAviso } from "@/lib/whatsapp/usuario";
import type { WhatsAppWebhookPayload } from "@/lib/whatsapp/webhook-types";
import {
  runKeywordAutomations,
  runButtonTapAutomations,
  runAnyMessageAutomations,
  runFirstMessageOfDayAutomations,
  resumePendingReplyWaits,
} from "@/lib/automations/engine";
import { getMediaUrl, downloadMedia } from "@/lib/whatsapp/graph";
import { notifyNewMessage } from "@/lib/push/send";
import { vistaPreviaDeMensaje } from "@/lib/push/aviso";
import { maybeRespondWithAiAgent } from "@/lib/ai/agent";
import { leerFila, textoDeFilaElegida } from "@/lib/agenda/citas-ia";
import { leerBoton, responderRecordatorio } from "@/lib/agenda/recordatorio-cita";
import { espacioPausado } from "@/lib/billing/pausa";
import { transcribeAudio } from "@/lib/ai/providers";
import { toPublicUrl } from "@/lib/supabase/config";
import { recordInboundMessage } from "@/lib/messaging/record";
import { contactoEnBloqueDeIa, iniciarPorBoton, iniciarPorMensaje, procesarEntrada } from "@/lib/flujos/motor";
import { AVISO_PENDIENTE, traducirErrorEntrante, traducirErrorEnvio } from "@/lib/whatsapp/errores";
import { saludarSiSigueVacio } from "@/lib/whatsapp/saludo-pendiente";
import { ingestarCuentaActualizada, ingestarEcos, ingestarHistorial, ingestarSyncDeContactos } from "@/lib/whatsapp/coexistencia-ingest";

// WhatsApp never tells a business when a customer has blocked them (privacy
// by design) — the closest signal available is this error code, meaning
// "recipient's number is not on WhatsApp or is otherwise unreachable".
// Several of these in a row is the practical proxy for "likely blocked".
const UNREACHABLE_ERROR_CODES = new Set([131026]);
const LIKELY_BLOCKED_THRESHOLD = 3;

async function recordUnreachableFailure(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string
) {
  const { data: contact } = await supabase
    .from("contacts")
    .select("consecutive_failures")
    .eq("id", contactId)
    .maybeSingle();
  const next = (contact?.consecutive_failures ?? 0) + 1;
  await supabase
    .from("contacts")
    .update({ consecutive_failures: next, likely_blocked: next >= LIKELY_BLOCKED_THRESHOLD })
    .eq("id", contactId);
}

async function resetContactReachability(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string
) {
  await supabase
    .from("contacts")
    .update({ consecutive_failures: 0, likely_blocked: false })
    .eq("id", contactId);
}

// Error 131049 means Meta itself blocked a MARKETING-category message to
// protect this specific user from ad/promo spam — it's a per-recipient
// signal from Meta, not something retrying or fixing our side changes.
// Tagging it automatically lets the workspace spot and eventually prune
// these contacts from future remarketing sends (they'd likely need a
// UTILITY-category template instead, which isn't subject to this limit).
// Error 131050: la persona le dijo a WhatsApp que no quiere mas mensajes de
// marketing de este negocio. No es un fallo que se arregle reintentando — es
// una decision suya, y cada insistencia pesa contra la calidad del numero.
// Queda anotada en el contacto para verla, filtrarla y dejarla fuera de los
// envios.
const MARKETING_OPT_OUT_ERROR_CODE = 131050;

async function anotarQueNoQuiereMarketing(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string
) {
  await supabase
    .from("contacts")
    .update({ marketing_opt_out_at: new Date().toISOString() })
    .eq("id", contactId)
    .is("marketing_opt_out_at", null);
}

const MARKETING_BLOCKED_ERROR_CODE = 131049;
const MARKETING_BLOCKED_TAG_NAME = "No apta para Marketing (Meta)";

async function tagContactAsMarketingBlocked(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  contactId: string
) {
  const { data: existingTag } = await supabase
    .from("tags")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("name", MARKETING_BLOCKED_TAG_NAME)
    .maybeSingle();

  let tagId = existingTag?.id;
  if (!tagId) {
    const { data: newTag } = await supabase
      .from("tags")
      .insert({ workspace_id: workspaceId, name: MARKETING_BLOCKED_TAG_NAME, color: "#e05252" })
      .select("id")
      .single();
    tagId = newTag?.id;
  }
  if (!tagId) return;

  await supabase.from("contact_tags").upsert({ contact_id: contactId, tag_id: tagId });
}

/**
 * Si este es el primer mensaje que manda el contacto hoy.
 *
 * Se mira sobre los mensajes ya guardados, excluyendo el que acaba de entrar:
 * cuando esto corre, el mensaje actual ya esta en la tabla.
 */
async function esElPrimerMensajeDelDia(
  supabase: ReturnType<typeof createAdminClient>,
  contactId: string,
  waMessageId: string
): Promise<boolean> {
  const inicioDelDia = new Date();
  inicioDelDia.setHours(0, 0, 0, 0);

  const { data } = await supabase
    .from("messages")
    .select("id, conversations!inner(contact_id)")
    .eq("conversations.contact_id", contactId)
    .eq("direction", "in")
    .neq("wa_message_id", waMessageId)
    .gte("created_at", inicioDelDia.toISOString())
    .limit(1);

  return (data ?? []).length === 0;
}

const extensionFromMime: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "video/mp4": "mp4",
  "application/pdf": "pdf",
};

// Finds or creates the contact for an inbound message. Prefers matching by
// bsuid (Meta's Business-Scoped User ID) when we have one on file — it's
// stable per user+business even if "wa_id" itself changes representation
// between messages (e.g. a username-only contact vs. a phone number once
// Contact Book links them). Falls back to the existing wa_id-based upsert,
// which is still how virtually every contact resolves today.
export async function resolveContact(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  waId: string,
  bsuid: string | null,
  profileName: string | undefined,
  // @usuario de WhatsApp, si Meta lo mando. Solo se escribe cuando llega: un null nunca borra el que ya hay.
  username: string | null = null
): Promise<{ id: string } | null> {
  // Regla del nombre (0104): el perfil de WhatsApp solo rellena cuando el
  // contacto no tiene nombre o cuando el nombre actual vino de WhatsApp. Si
  // el cliente lo edito o lo subio por Excel (name_source manual/import),
  // ese nombre manda y no se toca.
  const nombreSiCorresponde = (existing: { name: string | null; name_source: string | null }) =>
    profileName && (!existing.name || existing.name_source === "whatsapp" || existing.name_source === null)
      ? { name: profileName, name_source: "whatsapp" as const }
      : {};

  if (bsuid) {
    const { data: existing } = await supabase
      .from("contacts")
      .select("id, name, name_source")
      .eq("workspace_id", workspaceId)
      .eq("bsuid", bsuid)
      .maybeSingle();

    if (existing) {
      await supabase
        .from("contacts")
        .update({ wa_id: waId, ...nombreSiCorresponde(existing), ...(username ? { username } : {}) })
        .eq("id", existing.id);
      return existing;
    }
  }

  const { data: porNumero } = await supabase
    .from("contacts")
    .select("id, name, name_source")
    .eq("workspace_id", workspaceId)
    .eq("wa_id", waId)
    .maybeSingle();

  if (porNumero) {
    // Only include bsuid when we actually have one, so a null never wipes a
    // bsuid learned from an earlier message.
    const cambios = { ...nombreSiCorresponde(porNumero), ...(bsuid ? { bsuid } : {}), ...(username ? { username } : {}) };
    if (Object.keys(cambios).length > 0) {
      await supabase.from("contacts").update(cambios).eq("id", porNumero.id);
    }
    return porNumero;
  }

  const { data: contact } = await supabase
    .from("contacts")
    .upsert(
      {
        workspace_id: workspaceId,
        wa_id: waId,
        name: profileName,
        name_source: "whatsapp",
        ...(bsuid ? { bsuid } : {}),
        ...(username ? { username } : {}),
      },
      { onConflict: "workspace_id,wa_id", ignoreDuplicates: false }
    )
    .select("id")
    .single();

  return contact;
}

const MAX_MUESTRAS_DE_USUARIO = 40;

/**
 * Guarda una muestra (sin el texto del mensaje) del aviso de un contacto sin numero.
 * Se detiene sola al llegar a MAX_MUESTRAS_DE_USUARIO.
 */
async function guardarMuestraDeUsuario(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  contacto: unknown,
  mensaje: { type?: string; from?: string; user_id?: string } & Record<string, unknown>
) {
  try {
    const { count } = await supabase.from("muestras_webhook_usuarios").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= MAX_MUESTRAS_DE_USUARIO) return;
    await supabase.from("muestras_webhook_usuarios").insert({
      workspace_id: workspaceId,
      contacto: contacto ?? null,
      mensaje: { type: mensaje.type ?? null, claves: Object.keys(mensaje), from: mensaje.from ?? null, user_id: mensaje.user_id ?? null },
    });
  } catch {
    // Es un diagnostico: si falla, no pasa nada.
  }
}

export async function persistIncomingMedia(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  accessToken: string,
  mediaId: string
): Promise<{ url: string; mimeType: string } | null> {
  try {
    const { url, mime_type } = await getMediaUrl(mediaId, accessToken);
    const blob = await downloadMedia(url, accessToken);
    const ext = extensionFromMime[mime_type] ?? "bin";
    const path = `${workspaceId}/in/${mediaId}.${ext}`;

    const { error } = await supabase.storage
      .from("chat-media")
      .upload(path, blob, { contentType: mime_type, upsert: true });
    if (error) return null;

    const {
      data: { publicUrl: rawPublicUrl },
    } = supabase.storage.from("chat-media").getPublicUrl(path);
    const publicUrl = toPublicUrl(rawPublicUrl);

    return { url: publicUrl, mimeType: mime_type };
  } catch {
    return null;
  }
}

// Whisper (transcription) only exists on OpenAI — reuses the workspace's own
// AI agent key if they connected OpenAI. No Anthropic-only equivalent today,
// so voice notes for those workspaces are still saved but not transcribed.
async function transcribeIncomingAudio(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  mediaUrl: string,
  contactId: string,
  waId: string,
  chat?: { lineaId: string | null; asignadoA: string | null }
): Promise<string | null> {
  // Basta con que el espacio tenga un agente de OpenAI activo (cualquier linea).
  const { data: agentes } = await supabase
    .from("ai_agents")
    .select("provider, api_key, is_active")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .eq("provider", "openai")
    .limit(1);
  // El agente vendedor (0169) usa la llave conectada aunque los agentes por linea esten apagados.
  const vendedor = await vendedorDelEspacio(supabase, workspaceId);
  let agent: { api_key: string } | null = agentes?.[0] ?? (vendedor && vendedorAtiende(vendedor, waId, chat) && vendedor.provider === "openai" ? vendedor : null);
  // En un bloque de IA de un flujo basta la llave: no depende del boton del agente.
  if (!agent && (await contactoEnBloqueDeIa(supabase, contactId))) {
    const conexion = await conexionDeIa(supabase, workspaceId);
    if (conexion?.provider === "openai") agent = conexion;
  }
  if (!agent) return null;

  try {
    const res = await fetch(mediaUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const text = await transcribeAudio(agent.api_key, blob, "audio.ogg");
    return text || null;
  } catch (err) {
    console.error(`Audio transcription failed for workspace=${workspaceId}:`, err);
    return null;
  }
}

export async function ingestWhatsAppWebhook(payload: WhatsAppWebhookPayload) {
  const supabase = createAdminClient();

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      // Avisos de la coexistencia: lo que el negocio hace desde su celular.
      if (change.field === "smb_message_echoes") {
        await ingestarEcos(supabase, change.value, { resolveContact, persistIncomingMedia });
        continue;
      }
      if (change.field === "history") {
        await ingestarHistorial(supabase, change.value, { resolveContact, persistIncomingMedia });
        continue;
      }
      if (change.field === "smb_app_state_sync") {
        await ingestarSyncDeContactos(supabase, change.value);
        continue;
      }
      if (change.field === "account_update") {
        await ingestarCuentaActualizada(supabase, entry.id, change.value);
        continue;
      }
      if (change.field !== "messages") continue;
      const { value } = change;
      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      const { data: account } = await supabase
        .from("whatsapp_accounts")
        .select("id, workspace_id, access_token")
        .eq("phone_number_id", phoneNumberId)
        .maybeSingle();

      if (!account) continue;
      const workspaceId = account.workspace_id as string;
      const whatsappAccountId = account.id as string;
      // Plan vencido sin pagar (o cuenta desactivada): el mensaje se guarda y
      // se avisa, pero no corre nada automatico hasta que pague (16 nov 2026).
      const pausado = await espacioPausado(supabase, workspaceId);

      for (const message of value.messages ?? []) {
        // Meta's webhook delivery is at-least-once — it resends the same
        // notification (same message.id) if it doesn't get a fast enough
        // response, so this fires more often than it looks like it should.
        // Without this check a single customer message could get inserted,
        // notified, and run through automations/the AI agent multiple times
        // — exactly what happened for 573112646990's "Es una extensión de
        // Chrome?" (saved 4x with the identical wa_message_id and second).
        const { data: existing } = await supabase
          .from("messages")
          .select("id, message_type, error_detail")
          .eq("wa_message_id", message.id)
          .maybeSingle();
        if (existing) {
          // Coexistencia (131060): el primer mensaje puede llegar vacio y, si
          // Meta lo vuelve a mandar con contenido, antes se descartaba por
          // repetido. Ahora se borra el aviso vacio y se procesa el real.
          const eraPendiente =
            existing.message_type === "unsupported" && (existing.error_detail as string | null)?.startsWith(AVISO_PENDIENTE);
          if (!eraPendiente || message.type === "unsupported") continue;
          console.info("whatsapp webhook: llego el contenido de un mensaje pendiente (131060)", {
            waMessageId: message.id,
            type: message.type,
            // Cuanto tardo Meta en mandar el contenido: sirve para ajustar la espera del saludo (0212).
            segundosDeDemora: Math.round(Date.now() / 1000 - Number(message.timestamp)),
          });
          await supabase.from("messages").delete().eq("id", existing.id);
        }

        // Usuarios de WhatsApp con nombre de usuario y numero oculto: Meta
        // puede mandar "from"/"wa_id" con el BSUID (CO.xxxx) u omitirlos y
        // dejar solo user_id. Antes, sin "from" el contacto no se creaba y
        // el mensaje se descartaba sin dejar rastro.
        const contactEntry =
          value.contacts?.find((c) => c.wa_id === message.from) ??
          value.contacts?.find((c) => c.user_id && c.user_id === message.user_id) ??
          value.contacts?.[0];
        const profileName = contactEntry?.profile?.name;
        const bsuid = message.user_id ?? contactEntry?.user_id ?? null;
        const waId = message.from || contactEntry?.wa_id || bsuid;
        if (!waId) {
          console.error("whatsapp webhook: mensaje sin remitente identificable", {
            workspaceId,
            messageId: message.id,
            type: message.type,
            contacts: value.contacts,
          });
          continue;
        }

        const username = usuarioDeAviso(contactEntry, message);
        // Pocas muestras de lo que Meta manda para quien escribe sin numero: sirven para saber
        // en que campo llega el @usuario. Nunca frena ni rompe el ingreso del mensaje.
        if (esContactoSinNumero(waId)) void guardarMuestraDeUsuario(supabase, workspaceId, contactEntry, message);
        const contact = await resolveContact(supabase, workspaceId, waId, bsuid, profileName, username);

        if (!contact) {
          console.error("whatsapp webhook: no se pudo crear el contacto", { workspaceId, waId, bsuid, messageId: message.id });
          continue;
        }

        // Any inbound message proves the number is reachable — clear
        // whatever failure streak/likely_blocked flag it had.
        await resetContactReachability(supabase, contact.id);

        const { data: conversation, error: conversationError } = await supabase
          .from("conversations")
          .upsert(
            {
              workspace_id: workspaceId,
              contact_id: contact.id,
              whatsapp_account_id: whatsappAccountId,
              last_message_at: new Date(Number(message.timestamp) * 1000).toISOString(),
              status: "open",
            },
            // Keyed by channel too, so the same contact texting two of the
            // workspace's numbers gets a separate thread per number instead
            // of one merged conversation.
            { onConflict: "workspace_id,contact_id,whatsapp_account_id" }
          )
          .select("id, assigned_agent_id, ad_source_id")
          .single();

        // This used to fail silently for any conversation whose
        // whatsapp_account_id was still null (pre-multi-number data) — a
        // non-null value being upserted doesn't match that row under the
        // 3-column constraint above, so Postgres collides with the OTHER
        // unique constraint on (workspace_id, contact_id) instead, a real
        // error that was never checked. 3,099 conversations were stuck this
        // way system-wide (see migration 0079) — logging now so a future
        // recurrence (e.g. a whatsapp_account_id pointing at a deleted
        // account) is visible instead of indistinguishable from "no
        // message ever arrived".
        if (conversationError || !conversation) {
          console.error("whatsapp webhook: conversation upsert failed", conversationError, {
            workspaceId,
            contactId: contact.id,
            whatsappAccountId,
          });
          continue;
        }

        // Only Meta ("ad") referrals identify a paid campaign — organic
        // "post" shares also set referral but aren't Meta Ads. Written once:
        // a conversation's ad attribution is whichever ad started it, so a
        // later message (which won't carry referral again) must not clear it.
        if (
          message.referral?.source_type === "ad" &&
          message.referral.source_id &&
          !conversation.ad_source_id
        ) {
          await supabase
            .from("conversations")
            .update({
              ad_source_id: message.referral.source_id,
              ad_headline: message.referral.headline ?? null,
              ad_body: message.referral.body ?? null,
              ctwa_clid: message.referral.ctwa_clid ?? null,
            })
            .eq("id", conversation.id);
        }

        // Los stickers son un adjunto mas (webp, a veces animado). Sin
        // incluirlos aqui su archivo nunca se descargaba y el mensaje llegaba
        // sin media_url ni texto, o sea una burbuja vacia en el chat.
        const mediaPayload =
          message.image ??
          message.audio ??
          message.video ??
          message.document ??
          message.sticker ??
          null;

        let mediaUrl: string | null = null;
        let mediaMimeType: string | null = null;
        if (mediaPayload) {
          const persisted = await persistIncomingMedia(
            supabase,
            workspaceId,
            account.access_token,
            mediaPayload.id
          );
          mediaUrl = persisted?.url ?? null;
          mediaMimeType = persisted?.mimeType ?? mediaPayload.mime_type;
        }

        let audioTranscript: string | null = null;
        if (message.type === "audio" && mediaUrl && !pausado) {
          audioTranscript = await transcribeIncomingAudio(supabase, workspaceId, mediaUrl, contact.id, waId, {
            lineaId: whatsappAccountId ?? null,
            asignadoA: (conversation.assigned_agent_id as string | null) ?? null,
          });
        }

        // A tap-and-hold reaction has no text body of its own — the emoji
        // *is* the content, and it points at the message being reacted to
        // instead of being a message in its own right. Kept out of the
        // normal messageBody chain below so a removed reaction (emoji: "")
        // doesn't fall through to "no content" placeholders meant for real
        // messages.
        const isReaction = message.type === "reaction";
        const reactionEmoji = message.reaction?.emoji ?? null;

        // A template Quick Reply tap arrives as type "button"; a session
        // (non-template) interactive button tap arrives as type
        // "interactive" with button_reply. Both carry an id/payload that's
        // what a "button_tap" automation matches against — the visible
        // title is just for display, same treatment as a reaction: it's
        // not free text to run keyword automations/the AI agent against.
        const tappedButtonPayload =
          message.type === "button"
            ? message.button?.payload ?? null
            : message.interactive?.type === "button_reply"
              ? message.interactive.button_reply?.id ?? null
              : null;
        const tappedButtonTitle =
          message.type === "button" ? message.button?.text ?? null : message.interactive?.button_reply?.title ?? null;
        const isButtonTap = tappedButtonPayload !== null;

        // El cliente eligio un horario de la lista que le mostro el agente de IA.
        const filaElegida = message.interactive?.type === "list_reply" ? message.interactive.list_reply ?? null : null;
        const horarioElegido = textoDeFilaElegida(filaElegida?.id);

        const contextWaMessageId = isReaction ? message.reaction?.message_id ?? null : message.context?.id ?? null;

        const messageBody = isReaction
          ? reactionEmoji || null
          : isButtonTap
            ? tappedButtonTitle
            : filaElegida
            ? horarioElegido ?? filaElegida.title
            : message.text?.body ??
              (message.image?.caption || message.video?.caption || message.document?.caption) ??
              (message.document?.filename ?? null) ??
              (audioTranscript ? `🎙️ ${audioTranscript}` : null);

        // Cuando Meta no entrega el contenido (tipo "unsupported", media que
        // no pudo descargar) manda el motivo en `errors`. Guardarlo es lo que
        // convierte el "contenido no compatible" del chat en algo accionable,
        // y el log deja el mensaje crudo para poder identificar tipos nuevos.
        const errorEntrante = message.errors?.[0] ?? null;
        if (errorEntrante || message.type === "unsupported") {
          console.error("whatsapp webhook: contenido entrante no entregado", {
            workspaceId,
            waMessageId: message.id,
            type: message.type,
            errors: message.errors,
            mensaje: JSON.stringify(message).slice(0, 800),
          });
        }

        const { error: insertError } = await recordInboundMessage(supabase, {
          conversationId: conversation.id,
          messageType: isButtonTap || filaElegida ? "button" : message.type,
          body: messageBody,
          mediaUrl,
          mediaMimeType,
          waMessageId: message.id,
          contextWaMessageId,
          errorDetail: errorEntrante ? traducirErrorEntrante(errorEntrante, message.unsupported?.type ?? null) : null,
          createdAt: new Date(Number(message.timestamp) * 1000).toISOString(),
        });
        // This insert's error used to go unchecked — a failure here looked
        // identical to the webhook never having arrived at all.
        if (insertError) {
          console.error("whatsapp webhook: messages insert failed", insertError, {
            isButtonTap,
            messageType: message.type,
            waMessageId: message.id,
          });
          continue;
        }

        // Arranca ya y no se espera aqui: los flujos y las automatizaciones de
        // abajo no tienen por que demorarse lo que tarde la IA en leer la foto.
        const lecturaEnCurso =
          message.type === "image" && mediaUrl && !pausado
            ? leerImagenEntrante(supabase, {
                workspaceId,
                conversationId: conversation.id,
                contactId: contact.id,
                waId,
                whatsappAccountId,
                waMessageId: message.id,
                mediaUrl,
                mimeType: mediaMimeType,
                cliente: profileName?.trim() || waId,
              })
            : null;

        const notificationPreview = isReaction
          ? reactionEmoji
            ? `Reaccionó ${reactionEmoji} a un mensaje`
            : "Quitó una reacción"
          : isButtonTap
            ? `Tocó el botón "${tappedButtonTitle}"`
            : vistaPreviaDeMensaje(message.type, messageBody);

        await notifyNewMessage(
          supabase,
          workspaceId,
          conversation.id,
          conversation.assigned_agent_id,
          profileName ?? null,
          waId,
          notificationPreview
        );

        // Cuenta pausada: ni flujos, ni automatizaciones, ni IA.
        if (pausado) continue;

        // Primer mensaje vacio (131060): si a los 10 s Meta no mando el contenido, se saluda (0212).
        if (errorEntrante?.code === 131060) {
          void saludarSiSigueVacio(supabase, {
            workspaceId,
            conversationId: conversation.id,
            contactId: contact.id,
            waId,
            whatsappAccountId,
            waMessageId: message.id,
          }).catch((err) => console.error(`saludo de mensaje pendiente fallido: workspace=${workspaceId} conversacion=${conversation.id}:`, err));
        }

        // Botones del recordatorio de la cita (0208), o la nueva hora que eligio
        // despues de tocar "Cambiar la cita": se resuelven sin pasar por la IA.
        const filaDeCita = leerFila(filaElegida?.id);
        const delRecordatorio = filaDeCita?.citaId
          ? { accion: "cambiar" as const, citaId: filaDeCita.citaId, inicio: filaDeCita.inicio }
          : leerBoton(tappedButtonPayload);
        if (delRecordatorio) {
          void responderRecordatorio(supabase, { workspaceId, conversationId: conversation.id, contactId: contact.id, waId, ...delRecordatorio }).catch((err) =>
            console.error(`recordatorio de cita sin responder: workspace=${workspaceId} conversacion=${conversation.id}:`, err)
          );
          continue;
        }

        // Eligio un horario de cita: lo termina el agente de IA que se lo ofrecio.
        if (horarioElegido) {
          void maybeRespondWithAiAgent(supabase, workspaceId, conversation.id, contact.id).catch((err) =>
            console.error(`cita de IA fallida: workspace=${workspaceId} conversacion=${conversation.id}:`, err)
          );
          continue;
        }

        // Flujos manda sobre todo lo demas. Si el contacto ya esta dentro de
        // uno, el flujo decide que pasa con este mensaje y nada mas se mete:
        // las automatizaciones, los seguimientos y la IA responderian encima
        // y el cliente veria una conversacion cruzada.
        const loTomoUnFlujo = await procesarEntrada(supabase, contact.id, {
          botonId: isButtonTap ? tappedButtonPayload : null,
          texto: message.text?.body ?? null,
          lecturaEnCurso,
        });

        if (loTomoUnFlujo) continue;

        if (isButtonTap && tappedButtonPayload) {
          // Un flujo que escuche este boton manda sobre la automatizacion.
          const flujoDelBoton = await iniciarPorBoton(supabase, workspaceId, contact.id, conversation.id, {
            id: tappedButtonPayload,
            titulo: tappedButtonTitle,
            whatsappAccountId,
          });
          if (flujoDelBoton) continue;

          await runButtonTapAutomations(supabase, workspaceId, contact.id, tappedButtonPayload, whatsappAccountId);
        }

        // A reaction isn't something to auto-reply to — running keyword
        // automations or the AI agent off an emoji would be nonsensical.
        // Same for a button tap: it already ran its own trigger above.
        let matchedAutomation = false;

        // A "wait_for_reply" step (see engine.ts) has no content requirement
        // — any inbound message counts as the reply it's waiting for, so
        // this checks before the text/reaction gating below. Like the other
        // triggers, matching here only skips the AI-agent fallback further
        // down (matchedAutomation) — a keyword automation can still fire
        // independently if the reply text happens to match one.
        if (!isReaction) {
          matchedAutomation = await resumePendingReplyWaits(supabase, workspaceId, contact.id);
        }

        // No estaba dentro de ningun flujo: ¿alguno deberia arrancar con este
        // mensaje? Va antes que las automatizaciones por la misma razon de
        // arriba, y solo entra un flujo por contacto.
        if (!matchedAutomation && !isReaction) {
          const arranco = await iniciarPorMensaje(supabase, workspaceId, contact.id, conversation.id, {
            texto: message.text?.body ?? null,
            esPrimeroDelDia: await esElPrimerMensajeDelDia(supabase, contact.id, message.id),
            whatsappAccountId,
          });
          if (arranco) continue;
        }

        if (!matchedAutomation && !isReaction && !isButtonTap) {
          // Content-agnostic triggers — fire regardless of message type
          // (text, image, audio...), unlike keyword matching which needs
          // actual text to search.
          const matchedAny = await runAnyMessageAutomations(supabase, workspaceId, contact.id, whatsappAccountId);
          const matchedFirstOfDay = await runFirstMessageOfDayAutomations(supabase, workspaceId, contact.id, whatsappAccountId);
          matchedAutomation = matchedAny || matchedFirstOfDay;
        }

        const textForAutomations =
          isReaction || isButtonTap ? null : message.text?.body ?? audioTranscript;
        if (textForAutomations) {
          const matchedKeyword = await runKeywordAutomations(
            supabase,
            workspaceId,
            contact.id,
            textForAutomations,
            whatsappAccountId
          );
          matchedAutomation = matchedAutomation || matchedKeyword;
        }

        if (!matchedAutomation && textForAutomations) {
          // Sin retener el webhook (1 dic 2026): el vendedor espera unos segundos con
          // "escribiendo..." antes de responder, y Meta reenvia el mensaje si tardamos
          // en contestarle. Igual que la respuesta a imagenes (responderImagenCuandoSeLea).
          void maybeRespondWithAiAgent(supabase, workspaceId, conversation.id, contact.id).catch((err) =>
            console.error(`respuesta de IA fallida: workspace=${workspaceId} conversacion=${conversation.id}:`, err)
          );
        }

        if (!matchedAutomation && lecturaEnCurso) {
          void responderImagenCuandoSeLea(supabase, lecturaEnCurso, {
            workspaceId,
            conversationId: conversation.id,
            contactId: contact.id,
            waMessageId: message.id,
          });
        }
      }

      for (const status of value.statuses ?? []) {
        let errorDetail: string | null = null;
        let errorCode: number | null = null;
        if (status.status === "failed" && status.errors?.length) {
          console.error(
            `whatsapp delivery failed for wa_message_id=${status.id}:`,
            JSON.stringify(status.errors)
          );
          errorDetail = traducirErrorEnvio(status.errors[0]);
          errorCode = status.errors[0].code;
        }

        // Hora en que Meta dice que se entrego o se leyo (0185): el chat la
        // muestra bajo cada mensaje enviado ("Leído hoy 2:41 p. m.").
        const cuandoMeta = Number(status.timestamp) > 0 ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString();
        const { data: updatedMessages } = await supabase
          .from("messages")
          .update({
            status: status.status,
            error_detail: errorDetail,
            ...(status.status === "delivered" ? { entregado_el: cuandoMeta } : {}),
            ...(status.status === "read" ? { leido_el: cuandoMeta } : {}),
          })
          .eq("wa_message_id", status.id)
          .select("conversation_id");

        // Campaign sends are only ever marked "sent" at API-accept time —
        // this is what later corrects that to the real outcome (delivered,
        // read, or a genuine failure like Meta's ecosystem-health throttling)
        // once the async status webhook actually confirms it.
        await supabase
          .from("campaign_recipients")
          .update({ status: status.status, error_message: errorDetail })
          .eq("wa_message_id", status.id);

        // Sin mensaje guardado: puede ser una prueba de plantilla (0209), que no
        // vive en ningun chat. "sent" ya es su estado inicial.
        if (!updatedMessages?.length && status.status !== "sent") {
          await supabase
            .from("plantillas_pruebas")
            .update({ status: status.status, error_detail: errorDetail })
            .eq("wa_message_id", status.id);
        }

        const conversationId = updatedMessages?.[0]?.conversation_id;
        if (!conversationId) continue;

        const { data: conversation } = await supabase
          .from("conversations")
          .select("contact_id")
          .eq("id", conversationId)
          .maybeSingle();
        if (!conversation) continue;

        if (status.status === "failed" && errorCode && UNREACHABLE_ERROR_CODES.has(errorCode)) {
          await recordUnreachableFailure(supabase, conversation.contact_id);
        } else if (status.status === "delivered" || status.status === "read") {
          await resetContactReachability(supabase, conversation.contact_id);
        }

        if (status.status === "failed" && errorCode === MARKETING_OPT_OUT_ERROR_CODE) {
          await anotarQueNoQuiereMarketing(supabase, conversation.contact_id);
        }

        if (status.status === "failed" && errorCode === MARKETING_BLOCKED_ERROR_CODE) {
          await tagContactAsMarketingBlocked(supabase, workspaceId, conversation.contact_id);
        }

        // Meta reports the same conversation.id on every status update for
        // messages inside that conversation — insert once per conversation,
        // ignoring the duplicate on later delivered/read updates. Only
        // "business_initiated" conversations count against the daily
        // messaging limit tier (250/1K/10K/...); user-initiated ones (a
        // reply within the customer's 24h window) don't.
        if (status.conversation?.id && status.conversation.origin?.type === "business_initiated") {
          await supabase.from("conversation_opens").upsert(
            {
              workspace_id: workspaceId,
              contact_id: conversation.contact_id,
              meta_conversation_id: status.conversation.id,
              origin_type: status.conversation.origin.type,
            },
            { onConflict: "meta_conversation_id", ignoreDuplicates: true }
          );
        }
      }
    }
  }
}
