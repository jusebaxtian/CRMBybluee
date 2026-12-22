"use server";

import { imagenCompatible } from "@/lib/whatsapp/imagen-compatible";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateMediaMime, validateMediaSize } from "@/lib/whatsapp/media-limits";
import { resolveCampaignAudience, type AudienceParams } from "@/lib/campaigns/audience";
import { startCampaignSend } from "@/lib/campaigns/send";
import { toPublicUrl } from "@/lib/supabase/config";
import { requireWorkspace } from "@/lib/auth/with-workspace";
import { esEtapa } from "@/lib/leads/etapas";
import { diaValido } from "@/lib/leads/meses";
import { nombreParaRuta } from "@/lib/storage/nombre-archivo";
import { errorDeLimite, LIMITE_POR_TRAMO, type LimiteDeLinea } from "@/lib/campaigns/limite-envio";
import { getPhoneNumberStatus, getWabaStatus, tramoEfectivo } from "@/lib/whatsapp/graph";

function readAudienceParams(formData: FormData, sendType: "template" | "free_text"): AudienceParams {
  return {
    includeTagIds: formData.getAll("includeTagIds").map(String).filter(Boolean),
    excludeTagIds: formData.getAll("excludeTagIds").map(String).filter(Boolean),
    createdFromRaw: String(formData.get("createdFrom") ?? "") || null,
    createdToRaw: String(formData.get("createdTo") ?? "") || null,
    etapas: formData.getAll("etapas").map(String).filter(esEtapa),
    asignadoId: /^[0-9a-f-]{36}$/i.test(String(formData.get("asignadoId") ?? "")) ? String(formData.get("asignadoId")) : null,
    etapaFecha: leerEtapaFecha(formData),
    // Free-form messages only work within the 24h window — forcing this
    // avoids creating a campaign that would fail on every single recipient.
    // Una plantilla, en cambio, llega con la ventana abierta o cerrada: para
    // eso se hacen los masivos. Se ignora lo que mande el formulario porque
    // hasta el 5 oct 2026 habia un casillero que lo reducia a quien escribio
    // en las ultimas 24 h (69 contactos quedaban en 3) y los borradores viejos
    // lo guardaron.
    audienceWindow: sendType === "free_text" ? "open" : "all",
  };
}

/** La fecha de llegada a una etapa que viene de Admin > Leads (0210), o null sin fechas. */
function leerEtapaFecha(formData: FormData): AudienceParams["etapaFecha"] {
  const de = String(formData.get("etapaFechaDe") ?? "");
  const desde = diaValido(String(formData.get("etapaDesde") ?? ""));
  const hasta = diaValido(String(formData.get("etapaHasta") ?? ""));
  if (!esEtapa(de) || (!desde && !hasta)) return null;
  return { de, desde, hasta };
}

/** Columnas de la campaña para la fecha de llegada a la etapa. */
function columnasEtapaFecha(f: AudienceParams["etapaFecha"]) {
  return {
    audience_etapa_fecha_de: f?.de ?? null,
    audience_etapa_desde: f?.desde ?? null,
    audience_etapa_hasta: f?.hasta ?? null,
  };
}

// Reads the "send now" vs "schedule for later" choice from the form.
// Returns null (send now, no scheduling) or an ISO string in the future.
function readScheduledAt(formData: FormData): { scheduledAt: string | null; error?: string } {
  const sendMode = String(formData.get("sendMode") ?? "now");
  if (sendMode !== "schedule") return { scheduledAt: null };

  const raw = String(formData.get("scheduledAt") ?? "");
  if (!raw) return { scheduledAt: null, error: "Elige la fecha y hora de envío." };

  const date = new Date(raw);
  if (isNaN(date.getTime())) return { scheduledAt: null, error: "Fecha y hora inválidas." };
  if (date.getTime() <= Date.now()) {
    return { scheduledAt: null, error: "La fecha programada debe ser en el futuro." };
  }
  return { scheduledAt: date.toISOString() };
}

export async function uploadCampaignMedia(formData: FormData) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const file = formData.get("file") as File | null;
  const mediaKind = String(formData.get("mediaKind") ?? "") as "image" | "video" | "document";
  if (!file || file.size === 0) return { error: "Selecciona un archivo." };

  const mimeError = validateMediaMime(mediaKind, file.type);
  if (mimeError) return { error: mimeError };
  const sizeError = validateMediaSize(mediaKind, file.size);
  if (sizeError) return { error: sizeError };

  let cuerpo: Buffer | File = file;
  let tipoArchivo = file.type;
  let nombreArchivo = file.name;
  if (mediaKind === "image") {
    try {
      const lista = await imagenCompatible(Buffer.from(await file.arrayBuffer()), file.name);
      cuerpo = lista.buffer;
      tipoArchivo = lista.mime;
      nombreArchivo = lista.nombre;
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  const admin = createAdminClient();
  const path = `${workspaceId}/campaigns/${Date.now()}-${nombreParaRuta(nombreArchivo)}`;

  const { error } = await admin.storage.from("chat-media").upload(path, cuerpo, { contentType: tipoArchivo });
  if (error) return { error: error.message };

  const {
    data: { publicUrl: rawPublicUrl },
  } = admin.storage.from("chat-media").getPublicUrl(path);
  const publicUrl = toPublicUrl(rawPublicUrl);

  return { success: true as const, url: publicUrl, filename: nombreArchivo };
}

// Lets the campaign form show a live "se enviará a N contactos" count
// before creating anything — same audience resolution the real create/edit
// actions use, so the number never lies.
export async function previewAudienceCount(formData: FormData) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const sendType = String(formData.get("sendType") ?? "template") as "template" | "free_text";
  const { contactIds } = await resolveCampaignAudience(supabase, workspaceId, readAudienceParams(formData, sendType));
  return { count: contactIds.length };
}

/**
 * La plantilla debe existir en la WABA de la linea desde la que se envia
 * (migracion 0106); si no, Meta rechaza cada envio con #132001.
 */
async function plantillaSirveParaLinea(
  supabase: SupabaseClient,
  workspaceId: string,
  templateId: string | null,
  whatsappAccountId: string | null
): Promise<string | null> {
  if (!templateId) return null;
  const [{ data: plantilla }, { data: linea }] = await Promise.all([
    supabase.from("templates").select("waba_id, meta_template_name").eq("id", templateId).eq("workspace_id", workspaceId).maybeSingle(),
    whatsappAccountId
      ? supabase.from("whatsapp_accounts").select("waba_id, display_phone_number").eq("id", whatsappAccountId).eq("workspace_id", workspaceId).maybeSingle()
      : supabase.from("whatsapp_accounts").select("waba_id, display_phone_number").eq("workspace_id", workspaceId).neq("status", "frozen").order("connected_at").limit(1).maybeSingle(),
  ]);
  if (!plantilla) return "Selecciona una plantilla.";
  if (linea && plantilla.waba_id && plantilla.waba_id !== linea.waba_id) {
    return `La plantilla "${plantilla.meta_template_name}" no existe en la línea ${linea.display_phone_number}. Elige otra línea o crea la plantilla para esa línea.`;
  }
  return null;
}

/**
 * Limite de envios de Meta de la linea desde la que sale la campaña, y cuantas
 * personas distintas ya recibieron plantilla en las ultimas 24 h. Si Meta no
 * responde se devuelve "desconocido" y no se bloquea nada.
 */
async function leerLimiteDeLinea(
  supabase: SupabaseClient,
  workspaceId: string,
  whatsappAccountId: string | null
): Promise<LimiteDeLinea> {
  const consulta = supabase
    .from("whatsapp_accounts")
    .select("id, phone_number_id, waba_id, access_token")
    .eq("workspace_id", workspaceId);
  const { data: linea } = whatsappAccountId
    ? await consulta.eq("id", whatsappAccountId).maybeSingle()
    : await consulta.neq("status", "frozen").order("connected_at").limit(1).maybeSingle();
  if (!linea?.phone_number_id || !linea.access_token) return { tipo: "desconocido" };

  try {
    const [numero, waba, uso] = await Promise.all([
      getPhoneNumberStatus(linea.phone_number_id, linea.access_token),
      linea.waba_id ? getWabaStatus(linea.waba_id, linea.access_token).catch(() => null) : Promise.resolve(null),
      supabase.rpc("dashboard_uso_diario", { p_workspace_id: workspaceId }),
    ]);
    const tramo = tramoEfectivo(numero?.messaging_limit_tier, waba?.whatsapp_business_manager_messaging_limit);
    if (!tramo || !(tramo in LIMITE_POR_TRAMO)) return { tipo: "desconocido" };
    const limite = LIMITE_POR_TRAMO[tramo];
    if (limite === null) return { tipo: "sin_limite" };
    const usadoHoy = Number(
      ((uso.data ?? []) as { whatsapp_account_id: string | null; contactos: number }[]).find(
        (u) => u.whatsapp_account_id === linea.id
      )?.contactos ?? 0
    );
    return { tipo: "limite", limite, usadoHoy };
  } catch {
    return { tipo: "desconocido" };
  }
}

/** Para el formulario: el limite de la linea elegida, para avisar antes de crear. */
export async function limiteDeEnvio(whatsappAccountId: string | null): Promise<LimiteDeLinea> {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { tipo: "desconocido" };
  return leerLimiteDeLinea(ctx.supabase, ctx.workspaceId, whatsappAccountId);
}

export async function createCampaign(_prevState: unknown, formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const sendType = String(formData.get("sendType") ?? "template") as "template" | "free_text";
  const templateId = String(formData.get("templateId") ?? "") || null;
  const messageBody = String(formData.get("messageBody") ?? "").trim() || null;
  const mediaUrl = String(formData.get("mediaUrl") ?? "") || null;
  const mediaFilename = String(formData.get("mediaFilename") ?? "") || null;
  const whatsappAccountId = String(formData.get("whatsappAccountId") ?? "") || null;
  const audienceParams = readAudienceParams(formData, sendType);

  if (!name) return { error: "El nombre es obligatorio." };
  if (sendType === "template" && !templateId) {
    return { error: "Selecciona una plantilla." };
  }
  if (sendType === "free_text" && !messageBody && !mediaUrl) {
    return { error: "Escribe un mensaje o adjunta un archivo." };
  }

  const { scheduledAt, error: scheduleError } = readScheduledAt(formData);
  if (scheduleError) return { error: scheduleError };

  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  if (sendType === "template") {
    const errorPlantilla = await plantillaSirveParaLinea(supabase, workspaceId, templateId, whatsappAccountId);
    if (errorPlantilla) return { error: errorPlantilla };
  }

  const { contactIds, matchedBeforeWindow } = await resolveCampaignAudience(supabase, workspaceId, audienceParams);

  // Por encima del limite de Meta la campaña no se crea: Meta rechazaria el resto.
  if (sendType === "template" && contactIds.length > 0) {
    const errorLimite = errorDeLimite(await leerLimiteDeLinea(supabase, workspaceId, whatsappAccountId), contactIds.length);
    if (errorLimite) return { error: errorLimite };
  }

  const { data: campaign, error } = await supabase
    .from("campaigns")
    .insert({
      workspace_id: workspaceId,
      name,
      send_type: sendType,
      template_id: sendType === "template" ? templateId : null,
      message_body: sendType === "free_text" ? messageBody : null,
      media_url: sendType === "free_text" ? mediaUrl : null,
      media_filename: sendType === "free_text" ? mediaFilename : null,
      whatsapp_account_id: whatsappAccountId,
      audience_tag_ids: audienceParams.includeTagIds.length > 0 ? audienceParams.includeTagIds : null,
      audience_exclude_tag_ids: audienceParams.excludeTagIds.length > 0 ? audienceParams.excludeTagIds : null,
      audience_etapas: audienceParams.etapas?.length ? audienceParams.etapas : null,
      audience_asignado_id: audienceParams.asignadoId ?? null,
      ...columnasEtapaFecha(audienceParams.etapaFecha),
      audience_created_from: audienceParams.createdFromRaw
        ? new Date(audienceParams.createdFromRaw).toISOString()
        : null,
      audience_created_to: audienceParams.createdToRaw
        ? new Date(`${audienceParams.createdToRaw}T23:59:59.999`).toISOString()
        : null,
      audience_window: audienceParams.audienceWindow,
      scheduled_at: scheduledAt,
    })
    .select("id")
    .single();

  if (error || !campaign) return { error: error?.message ?? "Error al crear la campaña." };

  // Creating a campaign with 0 recipients is never useful and, for
  // free-text sends, almost always means the audience matched contacts
  // but none had an open 24h window (e.g. a freshly imported list that
  // never wrote in) — surface that instead of leaving a silent empty draft.
  if (contactIds.length === 0) {
    await supabase.from("campaigns").delete().eq("id", campaign.id);
    if (matchedBeforeWindow === 0) {
      return {
        error:
          "Ningún contacto coincide con la audiencia elegida (etiquetas/fechas). Revisa los filtros.",
      };
    }
    return {
      error:
        `La audiencia tiene ${matchedBeforeWindow} contacto(s), pero ninguno tiene la ventana de 24h abierta ` +
        "(mensaje libre solo se puede enviar a quien te escribió en las últimas 24h). " +
        "Usa una plantilla aprobada para llegar a contactos que nunca te han escrito, como los que acabas de importar.",
    };
  }

  // Antes se ignoraba el error de este insert: si Postgres rechazaba el lote,
  // la campaña quedaba creada y vacia, y al darle Enviar salian 0 sin explicar
  // por que. Ahora la campaña no queda a medias y se dice que paso.
  const { error: errorDestinatarios } = await supabase.from("campaign_recipients").insert(
    contactIds.map((id) => ({ campaign_id: campaign.id, contact_id: id }))
  );
  if (errorDestinatarios) {
    await supabase.from("campaigns").delete().eq("id", campaign.id);
    return { error: `No se pudieron guardar los destinatarios de la campaña: ${errorDestinatarios.message}` };
  }

  redirect(`/dashboard/campaigns/${campaign.id}`);
}

// Edits a still-draft campaign — recomputes the audience from scratch since
// the filters may have changed. Only allowed while status is "draft" (once
// it's sending/completed/failed, editing wouldn't reach anyone new).
export async function updateCampaign(campaignId: string, _prevState: unknown, formData: FormData) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const { data: existing } = await supabase
    .from("campaigns")
    .select("id, status")
    .eq("id", campaignId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!existing) return { error: "Campaña no encontrada." };
  if (existing.status !== "draft") {
    return { error: "Esta campaña ya no se puede editar porque no está en borrador." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const sendType = String(formData.get("sendType") ?? "template") as "template" | "free_text";
  const templateId = String(formData.get("templateId") ?? "") || null;
  const messageBody = String(formData.get("messageBody") ?? "").trim() || null;
  const mediaUrl = String(formData.get("mediaUrl") ?? "") || null;
  const mediaFilename = String(formData.get("mediaFilename") ?? "") || null;
  const whatsappAccountId = String(formData.get("whatsappAccountId") ?? "") || null;
  const audienceParams = readAudienceParams(formData, sendType);

  if (!name) return { error: "El nombre es obligatorio." };
  if (sendType === "template" && !templateId) {
    return { error: "Selecciona una plantilla." };
  }
  if (sendType === "free_text" && !messageBody && !mediaUrl) {
    return { error: "Escribe un mensaje o adjunta un archivo." };
  }

  const { scheduledAt, error: scheduleError } = readScheduledAt(formData);
  if (scheduleError) return { error: scheduleError };
  if (sendType === "template") {
    const errorPlantilla = await plantillaSirveParaLinea(supabase, workspaceId, templateId, whatsappAccountId);
    if (errorPlantilla) return { error: errorPlantilla };
  }

  const { contactIds, matchedBeforeWindow } = await resolveCampaignAudience(supabase, workspaceId, audienceParams);
  if (contactIds.length === 0) {
    if (matchedBeforeWindow === 0) {
      return {
        error:
          "Ningún contacto coincide con la audiencia elegida (etiquetas/fechas). Revisa los filtros.",
      };
    }
    return {
      error:
        `La audiencia tiene ${matchedBeforeWindow} contacto(s), pero ninguno tiene la ventana de 24h abierta ` +
        "(mensaje libre solo se puede enviar a quien te escribió en las últimas 24h). " +
        "Usa una plantilla aprobada para llegar a contactos que nunca te han escrito.",
    };
  }

  if (sendType === "template") {
    const errorLimite = errorDeLimite(await leerLimiteDeLinea(supabase, workspaceId, whatsappAccountId), contactIds.length);
    if (errorLimite) return { error: errorLimite };
  }

  const { error } = await supabase
    .from("campaigns")
    .update({
      name,
      send_type: sendType,
      template_id: sendType === "template" ? templateId : null,
      message_body: sendType === "free_text" ? messageBody : null,
      media_url: sendType === "free_text" ? mediaUrl : null,
      whatsapp_account_id: whatsappAccountId,
      media_filename: sendType === "free_text" ? mediaFilename : null,
      audience_tag_ids: audienceParams.includeTagIds.length > 0 ? audienceParams.includeTagIds : null,
      audience_exclude_tag_ids: audienceParams.excludeTagIds.length > 0 ? audienceParams.excludeTagIds : null,
      audience_etapas: audienceParams.etapas?.length ? audienceParams.etapas : null,
      audience_asignado_id: audienceParams.asignadoId ?? null,
      ...columnasEtapaFecha(audienceParams.etapaFecha),
      audience_created_from: audienceParams.createdFromRaw
        ? new Date(audienceParams.createdFromRaw).toISOString()
        : null,
      audience_created_to: audienceParams.createdToRaw
        ? new Date(`${audienceParams.createdToRaw}T23:59:59.999`).toISOString()
        : null,
      audience_window: audienceParams.audienceWindow,
      scheduled_at: scheduledAt,
    })
    .eq("id", campaignId);
  if (error) return { error: error.message };

  // Recipients are recomputed from scratch — the old list may no longer
  // match the (possibly changed) audience filters.
  await supabase.from("campaign_recipients").delete().eq("campaign_id", campaignId);
  const { error: errorDestinatarios } = await supabase.from("campaign_recipients").insert(
    contactIds.map((id) => ({ campaign_id: campaignId, contact_id: id }))
  );
  if (errorDestinatarios) {
    // La lista vieja ya se borro; se avisa para que no parezca que se guardo.
    return {
      error: `No se pudieron guardar los destinatarios: ${errorDestinatarios.message}. Vuelve a guardar la campaña.`,
    };
  }

  redirect(`/dashboard/campaigns/${campaignId}`);
}

export async function deleteCampaign(campaignId: string) {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const { data: existing } = await supabase
    .from("campaigns")
    .select("id, status")
    .eq("id", campaignId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!existing) return { error: "Campaña no encontrada." };
  if (existing.status !== "draft") {
    return { error: "Solo se pueden eliminar campañas en borrador." };
  }

  const { error } = await supabase.from("campaigns").delete().eq("id", campaignId);
  if (error) return { error: error.message };

  revalidatePath("/dashboard/campaigns");
  redirect("/dashboard/campaigns");
}

export async function sendCampaign(campaignId: string) {
  // Decia "No autenticado.", pero la condicion no es esa: el usuario tiene
  // sesion y lo que falta es el espacio de trabajo. Ahora dice lo mismo que
  // las demas acciones.
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  // startCampaignSend awaits only the fast setup checks, then keeps sending
  // in the background — a campaign with thousands of recipients used to
  // hold this request open until every single one finished, which for
  // anything past a few hundred recipients ran well past nginx's 180s
  // timeout and errored out in the browser even though the send kept
  // going server-side regardless.
  const result = await startCampaignSend(supabase, workspaceId, campaignId);
  revalidatePath(`/dashboard/campaigns/${campaignId}`);
  return result;
}
