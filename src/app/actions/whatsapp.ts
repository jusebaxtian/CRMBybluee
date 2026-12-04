"use server";

import { revalidatePath } from "next/cache";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  exchangeCodeForToken,
  subscribeAppToWaba,
  registerPhoneNumber,
  getPhoneNumberDetails,
  getPhoneNumberCoexistence,
  listWabaPhoneNumbers,
  requestSmbAppDataSync,
  sendTextMessage,
  sendReaction,
  sendMediaMessage,
  uploadMedia,
} from "@/lib/whatsapp/graph";
import { validateMediaMime, validateMediaSize } from "@/lib/whatsapp/media-limits";
import { transcodeVideoToH264 } from "@/lib/whatsapp/video-transcode";
import { getWorkspaceId, getWorkspaceRole } from "@/lib/workspace";
import { resolveSendAccount } from "@/lib/whatsapp/account";
import { crearPlantillaSaludoInicial } from "@/lib/templates/saludo-inicial";
import { abrirConversacion } from "@/lib/whatsapp/conversacion";
import { toPublicUrl } from "@/lib/supabase/config";
import { requireWorkspace } from "@/lib/auth/with-workspace";
import { coexistenciaPermitidaPara } from "@/lib/whatsapp/coexistencia";
import { actualizarSync } from "@/lib/whatsapp/coexistencia-ingest";
import { recordOutboundMessage } from "@/lib/messaging/record";
import { enviarPlantillaAlChat } from "@/lib/whatsapp/enviar-plantilla";
import { limiteDeNumeros } from "@/lib/whatsapp/limite-numeros";
import { noSePuedeUsar, motivoDelExceso } from "@/lib/whatsapp/limite-plantilla";
import { nombreParaRuta } from "@/lib/storage/nombre-archivo";

const execFileAsync = promisify(execFile);

// The browser's MediaRecorder produces audio/webm (Chrome/Edge) or
// audio/mp4 (Safari) — WhatsApp's Cloud API only accepts AAC, AMR, MP3,
// MP4 audio, or OGG/Opus (its own voice-note format), so webm recordings
// are silently rejected by Meta. Re-encode to OGG/Opus before sending.
async function transcodeToOggOpus(buffer: Buffer, extEntrada: "webm" | "mp4" = "webm"): Promise<Buffer> {
  const id = crypto.randomUUID();
  const inPath = path.join(tmpdir(), `${id}-in.${extEntrada}`);
  const wavPath = path.join(tmpdir(), `${id}-mid.wav`);
  const outPath = path.join(tmpdir(), `${id}-out.ogg`);
  await writeFile(inPath, buffer);
  try {
    // Two passes: decode fully to a clean PCM WAV first, then encode that to
    // Opus/OGG — encoding straight from the source webm's Opus stream can
    // carry over timestamp/container quirks that Android's lenient player
    // shrugs off but iOS's WhatsApp rejects outright ("ya no disponible").
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      inPath,
      "-vn",
      "-ar",
      "48000",
      "-ac",
      "1",
      wavPath,
    ]);
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      wavPath,
      "-map_metadata",
      "-1",
      "-c:a",
      "libopus",
      // "voip" tunes Opus for speech instead of generic audio — matches the
      // exact profile WhatsApp's own voice-note recorder uses, which iOS's
      // stricter decoder requires.
      "-application",
      "voip",
      "-b:a",
      "32k",
      "-vbr",
      "on",
      "-compression_level",
      "10",
      outPath,
    ]);
    return await readFile(outPath);
  } finally {
    await unlink(inPath).catch(() => {});
    await unlink(wavPath).catch(() => {});
    await unlink(outPath).catch(() => {});
  }
}

function mediaTypeFromMime(mime: string): "image" | "audio" | "video" | "document" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

export async function connectWhatsApp(input: {
  code: string;
  wabaId: string;
  /** Vacio en coexistencia: Meta solo avisa la cuenta (WABA) y el numero se busca en ella. */
  phoneNumberId: string;
  label?: string;
  /** "api" (numero solo en la API, lo de siempre) o "coexistencia" (tambien sigue en la app del celular). */
  modo?: "api" | "coexistencia";
}) {
  const supabase = await createClient();
  const modoPedido = input.modo === "coexistencia" ? "coexistencia" : "api";

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado." };

  // El espacio activo, no la membresia del usuario: cuando el admin entra
  // "como el cliente" (impersonacion), el numero debe quedar en el espacio
  // del cliente. Antes se guardaba en el espacio del admin y al recargar el
  // cliente aparecia sin API (caso Tomas Inversiones, 14 sep 2026).
  const workspaceId = await getWorkspaceId(supabase);
  if (!workspaceId) return { error: "No se encontró tu workspace." };
  const membership = { workspace_id: workspaceId };

  if (modoPedido === "coexistencia" && !coexistenciaPermitidaPara(workspaceId)) {
    return { error: "La coexistencia todavía no está disponible para tu cuenta." };
  }

  // Plan + cupo extra concedido desde admin a este espacio.
  const { total: maxNumbers } = await limiteDeNumeros(supabase, membership.workspace_id);

  const { count: currentCount } = await supabase
    .from("whatsapp_accounts")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", membership.workspace_id)
    .neq("status", "frozen");

  try {
    const accessToken = await exchangeCodeForToken(input.code);

    // En coexistencia Meta no entrega el id del numero: se busca en la cuenta,
    // y se prefiere el que sigue vivo en la app WhatsApp Business.
    let phoneNumberId = input.phoneNumberId;
    if (modoPedido === "coexistencia" && !phoneNumberId) {
      const numeros = await listWabaPhoneNumbers(input.wabaId, accessToken);
      phoneNumberId = (numeros.find((n) => n.is_on_biz_app) ?? numeros[0])?.id ?? "";
      if (!phoneNumberId) return { error: "Meta no devolvió ningún número en esa cuenta de WhatsApp. Intenta de nuevo." };
    }

    // Reconnecting an already-connected number (same phone_number_id) isn't
    // blocked by this — the upsert below finds and updates that row instead
    // of adding a new one, so only a genuinely new number counts against
    // the cap.
    const { data: existingForThisNumber } = await supabase
      .from("whatsapp_accounts")
      .select("id, label")
      .eq("workspace_id", membership.workspace_id)
      .eq("phone_number_id", phoneNumberId)
      .maybeSingle();

    if (!existingForThisNumber && (currentCount ?? 0) >= maxNumbers) {
      return {
        error: `Tu plan permite hasta ${maxNumbers} número${maxNumbers === 1 ? "" : "s"} de WhatsApp. Mejora tu plan para conectar más.`,
      };
    }

    // Meta confirma el uso doble con is_on_biz_app. Si se pidio coexistencia y
    // no lo confirma, no se guarda como tal: seria una linea que se cree viva
    // en el celular y no lo esta.
    if (modoPedido === "coexistencia") {
      const estado = await getPhoneNumberCoexistence(phoneNumberId, accessToken);
      if (estado.is_on_biz_app !== true) {
        console.error("connectWhatsApp: Meta no confirmo la coexistencia", { workspaceId, waba: input.wabaId, phoneNumberId, estado });
        return {
          error:
            "Meta no confirmó que el número siga activo en tu app WhatsApp Business. Revisa que tengas la app actualizada e intenta de nuevo.",
        };
      }
    }

    await subscribeAppToWaba(input.wabaId, accessToken);
    // Required for the number to actually send/receive via the Cloud API —
    // Embedded Signup's own verification alone isn't enough (see comment on
    // registerPhoneNumber). Best-effort: some numbers arrive already
    // registered and this call 4xxs on those; not worth failing the whole
    // connection over.
    // En coexistencia NO se registra: Meta no lo permite en un numero de uso doble.
    if (modoPedido === "api") {
      try {
        await registerPhoneNumber(phoneNumberId, accessToken);
      } catch (err) {
        console.error("registerPhoneNumber failed (continuing):", err);
      }
    }
    const phoneDetails = await getPhoneNumberDetails(
      phoneNumberId,
      accessToken
    );

    const { error } = await supabase.from("whatsapp_accounts").upsert(
      {
        workspace_id: membership.workspace_id,
        waba_id: input.wabaId,
        phone_number_id: phoneNumberId,
        display_phone_number: phoneDetails.display_phone_number,
        access_token: accessToken,
        status: "connected",
        connection_mode: modoPedido,
        ...(modoPedido === "coexistencia"
          ? {
              coex_onboarded_at: new Date().toISOString(),
              coex_sync: { contactos: { estado: "pendiente" }, historial: { estado: "pendiente", progreso: 0 } },
            }
          : { coex_onboarded_at: null, coex_sync: null }),
        // Reconnecting (e.g. a token refresh) doesn't necessarily pass a
        // label again — keep whatever was already set instead of wiping it.
        label: input.label?.trim() || existingForThisNumber?.label || null,
      },
      // "workspace_id" alone used to be the unique key (one number per
      // workspace) — now it's (workspace_id, phone_number_id), since a
      // workspace can hold multiple numbers (see 0066 migration).
      // Reconnecting the SAME number still updates its existing row; a
      // genuinely new number inserts a new one instead of overwriting the
      // workspace's only row like before.
      { onConflict: "workspace_id,phone_number_id" }
    );

    if (error) {
      console.error(`connectWhatsApp: no se pudo guardar (workspace ${workspaceId}, numero ${phoneNumberId}):`, error.message);
      return { error: error.message };
    }

    // Coexistencia: Meta da UNA sola vez, y solo 24 horas, para pedir los
    // contactos y el historial. Primero contactos, luego historial. Si alguno
    // falla la linea queda conectada igual y el estado lo dice en la tarjeta.
    if (modoPedido === "coexistencia") {
      const { data: fila } = await supabase
        .from("whatsapp_accounts")
        .select("id")
        .eq("workspace_id", membership.workspace_id)
        .eq("phone_number_id", phoneNumberId)
        .maybeSingle();
      const admin = createAdminClient();
      if (fila) {
        try {
          await requestSmbAppDataSync(phoneNumberId, accessToken, "smb_app_state_sync");
        } catch (err) {
          console.error("coexistencia: no se pudo pedir la sincronizacion de contactos:", err);
          await actualizarSync(admin, fila.id, { contactos: { estado: "error" } });
        }
        try {
          await requestSmbAppDataSync(phoneNumberId, accessToken, "history");
        } catch (err) {
          console.error("coexistencia: no se pudo pedir el historial:", err);
          await actualizarSync(admin, fila.id, { historial: { estado: "error" } });
        }
      }
    }

    // Plantilla de arranque para todo espacio que conecta su API (una por WABA).
    await crearPlantillaSaludoInicial(supabase, membership.workspace_id, input.wabaId, accessToken);

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/templates");
    return { success: true, displayPhoneNumber: phoneDetails.display_phone_number, modo: modoPedido };
  } catch (err) {
    // Queda en el log del servidor: hasta ahora el mensaje solo lo veia el
    // cliente en pantalla y soporte no tenia como saber que fallo.
    const mensaje = err instanceof Error ? err.message : "Error desconocido.";
    console.error(`connectWhatsApp: fallo (workspace ${workspaceId}, waba ${input.wabaId}, numero ${input.phoneNumberId || "(sin id)"}): ${mensaje}`);
    return { error: mensaje };
  }
}

export async function disconnectWhatsApp(password: string, accountId: string) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const role = await getWorkspaceRole(supabase, workspaceId);
  if (role !== "owner" && role !== "admin") {
    return { error: "No tienes permiso para desconectar WhatsApp." };
  }

  if (!password) return { error: "Ingresa tu contraseña para confirmar." };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "No se pudo verificar tu sesión." };

  const { error: authError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (authError) return { error: "Contraseña incorrecta." };

  const { error } = await supabase
    .from("whatsapp_accounts")
    .delete()
    .eq("id", accountId)
    .eq("workspace_id", workspaceId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  return { success: true as const };
}

export async function renameWhatsAppAccount(accountId: string, label: string) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const { error } = await supabase
    .from("whatsapp_accounts")
    .update({ label: label.trim() || null })
    .eq("id", accountId)
    .eq("workspace_id", workspaceId);

  if (error) return { error: error.message };
  revalidatePath("/dashboard/settings");
  return { success: true as const };
}

async function sendToConversation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  conversationId: string,
  workspaceId: string,
  contactWaId: string,
  body: string,
  replyToWaMessageId?: string,
  whatsappAccountId?: string | null
) {
  const account = await resolveSendAccount(supabase, workspaceId, whatsappAccountId);

  if (!account) return { error: "Este workspace no tiene WhatsApp conectado." };

  try {
    const result = await sendTextMessage(
      account.phone_number_id,
      account.access_token,
      contactWaId,
      body,
      replyToWaMessageId
    );

    // Independent writes — no need to wait on one before starting the other.
    await recordOutboundMessage(supabase, {
      conversationId,
      messageType: "text",
      body,
      waMessageId: result.messages[0]?.id,
      contextWaMessageId: replyToWaMessageId ?? null,
      // Flags this as a human agent actively answering — campaigns skip a
      // contact with a recent sent_by_support message so a mass send
      // doesn't interrupt a conversation someone's live in right now.
      sentBySupport: true,
    });

    revalidatePath(`/dashboard/inbox/${conversationId}`);
    revalidatePath("/dashboard/inbox");
    return { success: true as const, conversationId };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Error desconocido." };
  }
}

export async function sendChatMedia(formData: FormData) {
  const supabase = await createClient();

  const conversationId = String(formData.get("conversationId") ?? "");
  const file = formData.get("file") as File | null;
  if (!conversationId || !file || file.size === 0) {
    return { error: "Adjunta un archivo." };
  }
  // Texto que viaja con el archivo. WhatsApp lo admite en imagen, video y
  // documento (no en audio) y lo limita a 1.024 caracteres.
  const texto = String(formData.get("caption") ?? "").trim();
  if (texto.length > 1024) return { error: "El texto que acompaña al archivo pasa de 1.024 caracteres." };

  const [
    {
      data: { user },
    },
    { data: conversation },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("conversations")
      .select("id, workspace_id, whatsapp_account_id, contacts(wa_id)")
      .eq("id", conversationId)
      .single(),
  ]);
  if (!user) return { error: "No autenticado." };

  if (!conversation) return { error: "Conversación no encontrada." };

  const account = await resolveSendAccount(
    supabase,
    conversation.workspace_id,
    conversation.whatsapp_account_id
  );

  if (!account) return { error: "Este workspace no tiene WhatsApp conectado." };

  const contactWaId = (conversation.contacts as unknown as { wa_id: string }).wa_id;
  const mediaType = mediaTypeFromMime(file.type);
  const textoDelArchivo = mediaType === "audio" ? "" : texto;

  // Catches an oversized/unsupported file synchronously, before spending an
  // upload on it — without this, WhatsApp accepts the send and only rejects
  // it later via the async status webhook, days removed from the moment the
  // agent picked the file (see friendlyWhatsAppError in ingest.ts). Webm
  // audio and video are exempt from the size check here — both get
  // transcoded below, so their real final size is only known afterward.
  // Notas de voz grabadas en el navegador: webm (Chrome/Android) o MP4
  // fragmentado (Safari/iOS). Las dos se convierten a OGG/Opus: el MP4 que
  // produce Safari Meta lo rechaza tal cual ("mimetype audio/mp4, however on
  // processing it is application/octet-stream"). Un .m4a/.mp3 adjuntado como
  // archivo no pasa por aqui.
  const esNotaDeVoz =
    mediaType === "audio" && (file.type.includes("webm") || /^nota-de-voz-/i.test(file.name));
  const mimeError = esNotaDeVoz ? null : validateMediaMime(mediaType, file.type);
  if (mimeError) return { error: "No se pudo enviar: " + mimeError };
  if (mediaType !== "video") {
    const sizeError = validateMediaSize(mediaType, file.size);
    if (sizeError) return { error: "No se pudo enviar: " + sizeError };
  }

  let uploadBuffer: Buffer | File = file;
  let uploadContentType = file.type;
  let uploadFilename = file.name;

  if (esNotaDeVoz) {
    try {
      const original = Buffer.from(await file.arrayBuffer());
      // Formato real por la firma binaria: la extension y el tipo pueden mentir.
      const firma = detectarFormatoAudio(original);
      if (firma === "vacio") return { error: "La nota de voz quedó vacía. Graba de nuevo." };
      if (firma === "desconocido") {
        return { error: "La grabación llegó en un formato que no se pudo leer. Intenta de nuevo o usa otro navegador." };
      }
      uploadBuffer = await transcodeToOggOpus(original, firma);
      // WhatsApp's media-link fetcher matches the Content-Type header against
      // its supported-format allowlist exactly — "audio/ogg; codecs=opus" (a
      // valid MIME type in general) doesn't match their "audio/ogg" entry, so
      // the message gets silently marked "failed" after Meta downloads it.
      uploadContentType = "audio/ogg";
      uploadFilename = file.name.replace(/\.(webm|mp4|m4a)$/i, "") + ".ogg";
    } catch (err) {
      // El detalle completo va al log; a la persona solo el resumen.
      console.error("nota de voz: fallo la conversion:", err instanceof Error ? err.message : err);
      return { error: "No se pudo procesar la nota de voz. Intenta grabarla de nuevo." };
    }
  }

  // Every video gets normalized to H.264/AAC regardless of source
  // codec/container — see the comment on transcodeVideoToH264 for why.
  if (mediaType === "video") {
    try {
      const original = Buffer.from(await file.arrayBuffer());
      const ext = file.name.split(".").pop() || "mp4";
      uploadBuffer = await transcodeVideoToH264(original, ext);
      uploadContentType = "video/mp4";
      uploadFilename = file.name.replace(/\.[^.]+$/, "") + ".mp4";
    } catch (err) {
      return {
        error:
          "No se pudo procesar el video: " +
          (err instanceof Error ? err.message : "error desconocido"),
      };
    }

    const sizeError = validateMediaSize("video", (uploadBuffer as Buffer).length);
    if (sizeError) return { error: "No se pudo enviar: " + sizeError };
  }

  const admin = createAdminClient();
  const storagePath = `${conversation.workspace_id}/${conversationId}/${Date.now()}-${nombreParaRuta(uploadFilename)}`;

  // Every media type is sent by uploaded media id, not by link — link-based
  // sends make Meta fetch the file back from our own storage over HTTP, and
  // any blip on that fetch fails the send outright (confirmed in
  // production for campaigns: a burst of "DNS resolution timed out"
  // failures under load — audio specifically can even show "delivered"
  // while leaving an unplayable voice note; see uploadMedia's comment).
  // Neither upload depends on the other's result, so run them together.
  const metaBuffer = Buffer.isBuffer(uploadBuffer)
    ? uploadBuffer
    : Buffer.from(await (uploadBuffer as File).arrayBuffer());

  const [{ error: uploadError }, metaMediaId] = await Promise.all([
    admin.storage.from("chat-media").upload(storagePath, uploadBuffer, { contentType: uploadContentType }),
    uploadMedia(account.phone_number_id, account.access_token, metaBuffer, uploadContentType, uploadFilename).catch(
      (err) => {
        console.error("media pre-upload to Meta failed, falling back to link:", err);
        return null;
      }
    ),
  ]);
  if (uploadError) return { error: uploadError.message };

  const {
    data: { publicUrl: rawPublicUrl },
  } = admin.storage.from("chat-media").getPublicUrl(storagePath);
  const publicUrl = toPublicUrl(rawPublicUrl);

  try {
    const source = metaMediaId ? { id: metaMediaId } : { link: publicUrl };

    const result = await sendMediaMessage(
      account.phone_number_id,
      account.access_token,
      contactWaId,
      mediaType,
      source,
      uploadFilename,
      textoDelArchivo || undefined
    );

    await recordOutboundMessage(supabase, {
      conversationId,
      messageType: mediaType,
      // Imagen y video: el texto va en body (asi lo muestran la burbuja y la lista).
      // Documento: body es el nombre del archivo, y el texto va en caption.
      body: mediaType === "document" ? uploadFilename : textoDelArchivo || null,
      caption: mediaType === "document" ? textoDelArchivo || null : null,
      mediaUrl: publicUrl,
      mediaMimeType: uploadContentType,
      waMessageId: result.messages[0]?.id,
      sentBySupport: true,
    });

    revalidatePath(`/dashboard/inbox/${conversationId}`);
    revalidatePath("/dashboard/inbox");
    return { success: true as const };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Error desconocido." };
  }
}

export async function sendMessage(input: {
  conversationId: string;
  body: string;
  replyToWaMessageId?: string;
}) {
  const supabase = await createClient();

  // Independent reads — run them together instead of one after another.
  const [
    {
      data: { user },
    },
    { data: conversation },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("conversations")
      .select("id, workspace_id, whatsapp_account_id, contacts(wa_id)")
      .eq("id", input.conversationId)
      .single(),
  ]);
  if (!user) return { error: "No autenticado." };

  if (!conversation) return { error: "Conversación no encontrada." };

  const contactWaId = (conversation.contacts as unknown as { wa_id: string }).wa_id;

  return sendToConversation(
    supabase,
    conversation.id,
    conversation.workspace_id,
    contactWaId,
    input.body,
    input.replyToWaMessageId,
    conversation.whatsapp_account_id
  );
}

/**
 * Reaccionar a un mensaje del cliente (dic 2026). `emoji` vacio quita la
 * reaccion. Se guarda como un mensaje "reaction" que apunta al reaccionado:
 * el chat ya sabe pintarlo encima de ese mensaje (reaccionesPorMensaje).
 * No cuenta como respuesta del equipo para los seguimientos.
 */
export async function reaccionarAMensaje(input: { messageId: string; emoji: string }) {
  const supabase = await createClient();
  const emoji = input.emoji.trim();
  if (emoji.length > 16) return { error: "Elige un solo emoji." };

  const [
    {
      data: { user },
    },
    { data: mensaje },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("messages")
      .select("id, direction, wa_message_id, created_at, conversation_id, conversations(id, workspace_id, whatsapp_account_id, contacts(wa_id))")
      .eq("id", input.messageId)
      .maybeSingle(),
  ]);
  if (!user) return { error: "No autenticado." };
  if (!mensaje || !mensaje.wa_message_id) return { error: "Mensaje no encontrado." };
  if (mensaje.direction !== "in") return { error: "Solo puedes reaccionar a los mensajes del cliente." };
  if (Date.now() - new Date(mensaje.created_at as string).getTime() > 30 * 86_400_000) {
    return { error: "WhatsApp no deja reaccionar a mensajes de hace más de 30 días." };
  }

  const conversation = mensaje.conversations as unknown as {
    id: string;
    workspace_id: string;
    whatsapp_account_id: string | null;
    contacts: { wa_id: string };
  } | null;
  if (!conversation) return { error: "Conversación no encontrada." };

  const account = await resolveSendAccount(supabase, conversation.workspace_id, conversation.whatsapp_account_id);
  if (!account) return { error: "Este workspace no tiene WhatsApp conectado." };

  try {
    const result = await sendReaction(
      account.phone_number_id,
      account.access_token,
      conversation.contacts.wa_id,
      mensaje.wa_message_id as string,
      emoji
    );
    await recordOutboundMessage(supabase, {
      conversationId: conversation.id,
      messageType: "reaction",
      body: emoji || null,
      waMessageId: result.messages[0]?.id,
      contextWaMessageId: mensaje.wa_message_id as string,
      excludeFromFollowups: true,
    });
    revalidatePath(`/dashboard/inbox/${conversation.id}`);
    return { success: true as const };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se pudo enviar la reacción." };
  }
}

export async function sendMessageToContact(input: { contactId: string; body: string }) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const { data: contact } = await supabase
    .from("contacts")
    .select("id, wa_id")
    .eq("id", input.contactId)
    .single();
  if (!contact) return { error: "Contacto no encontrado." };

  // Reutiliza el hilo mas reciente del contacto o lo abre con la linea por
  // defecto (una conversacion por contacto por linea, migracion 0108).
  const conversation = await abrirConversacion(supabase, workspaceId, contact.id);
  if (!conversation) return { error: "No se pudo abrir la conversación." };

  return sendToConversation(supabase, conversation.id, workspaceId, contact.wa_id, input.body);
}

/**
 * "Enviar plantilla" desde la tabla de contactos: abre (o reutiliza) la
 * conversacion del contacto en la linea elegida y manda la plantilla. Un
 * contacto sin chat previo solo puede recibir plantillas (regla de las 24 h),
 * por eso aqui no hay texto libre.
 */
export async function sendTemplateToContact(input: {
  contactId: string;
  templateId: string;
  whatsappAccountId?: string | null;
}) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const [{ data: contact }, { data: template }] = await Promise.all([
    supabase.from("contacts").select("id").eq("id", input.contactId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase
      .from("templates")
      .select("id, waba_id, status, body_text")
      .eq("id", input.templateId)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
  ]);
  if (!contact) return { error: "Contacto no encontrado." };
  if (!template) return { error: "Plantilla no encontrada." };
  if (template.status !== "APPROVED") return { error: "Esa plantilla aún no está aprobada por Meta." };
  // Aprobada no quiere decir enviable: si el cuerpo se pasa del limite de
  // WhatsApp al reemplazar las variables, Meta rechaza cada envio (132005).
  if (noSePuedeUsar(template.body_text)) {
    return { error: `Esta plantilla no se puede enviar. ${motivoDelExceso(template.body_text)}` };
  }

  // La plantilla vive en la WABA de la linea: si eligieron linea, tiene que ser una de esa WABA.
  let whatsappAccountId = input.whatsappAccountId ?? null;
  if (whatsappAccountId) {
    const { data: linea } = await supabase
      .from("whatsapp_accounts")
      .select("id, waba_id")
      .eq("id", whatsappAccountId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!linea) return { error: "Línea no encontrada." };
    if (template.waba_id && template.waba_id !== linea.waba_id) {
      return { error: "Esa plantilla no pertenece a la línea elegida." };
    }
  } else if (template.waba_id) {
    // Sin linea elegida: la primera linea de la WABA de la plantilla.
    const { data: linea } = await supabase
      .from("whatsapp_accounts")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("waba_id", template.waba_id)
      .neq("status", "frozen")
      .order("connected_at")
      .limit(1)
      .maybeSingle();
    whatsappAccountId = linea?.id ?? null;
  }

  const conversation = await abrirConversacion(supabase, workspaceId, contact.id, whatsappAccountId);
  if (!conversation) return { error: "No se pudo abrir la conversación." };

  const r = await sendTemplateToConversation({ conversationId: conversation.id, templateId: template.id });
  if ("error" in r) return { error: r.error };
  return { conversationId: conversation.id };
}

// Templates are the only message type WhatsApp allows outside the 24h
// customer-service window, so this is what the composer falls back to once
// that window closes.
export async function sendTemplateToConversation(input: {
  conversationId: string;
  templateId: string;
}) {
  const supabase = await createClient();
  const r = await enviarPlantillaAlChat(supabase, input.conversationId, input.templateId);
  if ("error" in r) return { error: r.error };
  revalidatePath(`/dashboard/inbox/${input.conversationId}`);
  revalidatePath("/dashboard/inbox");
  return { success: true as const };
}

/**
 * Configuracion > "Reportar compras a Meta Ads": busca (o crea) en Meta el
 * conjunto de datos vinculado a la cuenta de WhatsApp de esta linea (0197).
 * Ya no se pega a mano: uno no vinculado a la cuenta de WhatsApp no sirve.
 */
export async function conectarComprasMeta(accountId: string) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;
  const { data: cuenta } = await supabase
    .from("whatsapp_accounts")
    .select("id, waba_id, access_token, ctwa_dataset_id")
    .eq("id", accountId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!cuenta?.waba_id || !cuenta.access_token) return { error: "Esta línea no está conectada a WhatsApp." };
  const { conjuntoDeDatosDe } = await import("@/lib/meta/conversions");
  const r = await conjuntoDeDatosDe(cuenta as { id: string; waba_id: string; access_token: string; ctwa_dataset_id: string | null });
  if ("error" in r) return { error: `Meta no permitió conectar: ${r.error}` };
  revalidatePath("/dashboard/settings");
  return { success: true as const, datasetId: r.id };
}

// The Dataset ID from Events Manager that Click-to-WhatsApp Conversions API
// events get sent to — see src/lib/meta/conversions.ts for where it's used.
export async function saveCtwaDatasetId(datasetId: string, accountId: string) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const { error } = await supabase
    .from("whatsapp_accounts")
    .update({ ctwa_dataset_id: datasetId.trim() || null })
    .eq("id", accountId)
    .eq("workspace_id", workspaceId);
  if (error) return { error: error.message };

  revalidatePath("/dashboard/settings");
  return { success: true as const };
}

/** Formato real de un audio por su firma binaria (la extension puede mentir). */
function detectarFormatoAudio(buf: Buffer): "webm" | "mp4" | "vacio" | "desconocido" {
  if (buf.length < 64) return "vacio";
  // EBML (webm/matroska): 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "webm";
  // MP4/M4A: "ftyp" en el byte 4
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") return "mp4";
  return "desconocido";
}
