import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

const GRAPH_VERSION = "v21.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/**
 * Compras a Meta (Conversions API para mensajeria). Cuando un cliente que llego
 * por un anuncio "Click to WhatsApp" recibe una etiqueta de compra, se le avisa a
 * Meta que ese clic termino en venta, para que el Administrador de anuncios
 * optimice hacia gente que compra y no solo hacia gente que escribe.
 *
 * 1 dic 2026: el envio no seguia el formato de Meta (ctwa_clid suelto, sin la
 * cuenta de WhatsApp ni el valor) y usaba un conjunto de datos pegado a mano que
 * no estaba vinculado a la cuenta de WhatsApp. Ahora el conjunto de datos se
 * busca (o se crea) sobre la propia cuenta de WhatsApp, el evento lleva
 * user_data { whatsapp_business_account_id, ctwa_clid } y custom_data con el
 * valor, y cada compra queda registrada (meta_compras_enviadas, 0197): no se
 * repite y se ve si Meta la recibio.
 *
 * Guia: developers.facebook.com/documentation/ads-commerce/conversions-api/business-messaging
 */

type Cuenta = { id: string; waba_id: string; access_token: string; ctwa_dataset_id: string | null };

/** El cuerpo que Meta espera para una compra que vino de un anuncio de WhatsApp. */
export function cuerpoDeCompra(d: { wabaId: string; ctwaClid: string; valorCents: number | null; moneda: string; cuando: Date }) {
  return {
    data: [
      {
        event_name: "Purchase",
        event_time: Math.floor(d.cuando.getTime() / 1000),
        action_source: "business_messaging",
        messaging_channel: "whatsapp",
        user_data: { whatsapp_business_account_id: d.wabaId, ctwa_clid: d.ctwaClid },
        custom_data: { currency: d.moneda, value: d.valorCents ? d.valorCents / 100 : 0 },
      },
    ],
    partner_agent: "bybluee",
  };
}

/**
 * El conjunto de datos vinculado a la cuenta de WhatsApp: si ya existe, Meta lo
 * devuelve; si no, lo crea. Se guarda en la linea para mostrarlo en Configuracion.
 */
export async function conjuntoDeDatosDe(cuenta: Cuenta): Promise<{ id: string } | { error: string }> {
  try {
    const consulta = await fetch(`${GRAPH}/${cuenta.waba_id}/dataset?access_token=${encodeURIComponent(cuenta.access_token)}`);
    const existente = (await consulta.json()) as { data?: { id: string }[]; error?: { message?: string } };
    let id = existente.data?.[0]?.id ?? null;
    if (!id) {
      const creado = await fetch(`${GRAPH}/${cuenta.waba_id}/dataset?access_token=${encodeURIComponent(cuenta.access_token)}`, { method: "POST" });
      const r = (await creado.json()) as { id?: string; error?: { message?: string } };
      if (!r.id) return { error: r.error?.message ?? existente.error?.message ?? "Meta no devolvió el conjunto de datos." };
      id = r.id;
    }
    if (id !== cuenta.ctwa_dataset_id) {
      await createAdminClient().from("whatsapp_accounts").update({ ctwa_dataset_id: id }).eq("id", cuenta.id);
    }
    return { id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se pudo contactar a Meta." };
  }
}

export async function sendPurchaseConversionEvent(
  _supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  opciones: { valorCents?: number | null; moneda?: string } = {}
) {
  const admin = createAdminClient();
  const { data: conversation } = await admin
    .from("conversations")
    .select("id, ctwa_clid, whatsapp_account_id")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .not("ctwa_clid", "is", null)
    .order("last_message_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // La mayoria de los contactos no vienen de un anuncio: no hay nada que reportar.
  if (!conversation?.ctwa_clid) return;

  // Una compra por clic: si ya se envio, no se repite.
  const { data: yaEnviada } = await admin
    .from("meta_compras_enviadas")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("ctwa_clid", conversation.ctwa_clid)
    .eq("estado", "enviada")
    .limit(1)
    .maybeSingle();
  if (yaEnviada) return;

  const { data: cuenta } = conversation.whatsapp_account_id
    ? await admin.from("whatsapp_accounts").select("id, waba_id, access_token, ctwa_dataset_id").eq("id", conversation.whatsapp_account_id).maybeSingle()
    : await admin.from("whatsapp_accounts").select("id, waba_id, access_token, ctwa_dataset_id").eq("workspace_id", workspaceId).order("connected_at").limit(1).maybeSingle();
  if (!cuenta?.waba_id || !cuenta.access_token) return;

  const moneda = opciones.moneda ?? "COP";
  const valorCents = opciones.valorCents ?? null;
  const registrar = (estado: "enviada" | "error", detalle: string | null, datasetId: string | null) =>
    admin.from("meta_compras_enviadas").insert({
      workspace_id: workspaceId,
      whatsapp_account_id: cuenta.id,
      contact_id: contactId,
      conversation_id: conversation.id,
      ctwa_clid: conversation.ctwa_clid,
      dataset_id: datasetId,
      valor_cents: valorCents,
      moneda,
      estado,
      detalle: detalle ? detalle.slice(0, 500) : null,
    });

  const conjunto = await conjuntoDeDatosDe(cuenta as Cuenta);
  if ("error" in conjunto) {
    console.error(`compra a Meta: sin conjunto de datos, workspace=${workspaceId}: ${conjunto.error}`);
    await registrar("error", `No se pudo conectar el conjunto de datos de Meta: ${conjunto.error}`, null);
    return;
  }

  try {
    const res = await fetch(`${GRAPH}/${conjunto.id}/events?access_token=${encodeURIComponent(cuenta.access_token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        cuerpoDeCompra({ wabaId: cuenta.waba_id, ctwaClid: conversation.ctwa_clid, valorCents, moneda, cuando: new Date() })
      ),
    });
    const body = (await res.json()) as { events_received?: number; error?: { message?: string; error_user_msg?: string } };
    if (!res.ok || !body.events_received) {
      const msg = body.error?.error_user_msg || body.error?.message || `Meta respondió ${res.status}`;
      console.error(`compra a Meta rechazada: workspace=${workspaceId} contacto=${contactId}: ${msg}`);
      await registrar("error", msg, conjunto.id);
      return;
    }
    await registrar("enviada", null, conjunto.id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "No se pudo contactar a Meta.";
    console.error(`compra a Meta: fallo el envio, workspace=${workspaceId}: ${msg}`);
    await registrar("error", msg, conjunto.id);
  }
}

// Si la etiqueta esta marcada como compra, avisa a Meta con su valor. Se llama
// justo despues de poner una etiqueta.
export async function maybeTrackPurchaseFromTag(
  supabase: SupabaseClient,
  workspaceId: string,
  contactId: string,
  tagId: string
) {
  const { data: tag } = await supabase
    .from("tags")
    .select("marks_purchase, valor_compra_cents")
    .eq("id", tagId)
    .maybeSingle();
  if (!tag?.marks_purchase) return;

  await sendPurchaseConversionEvent(supabase, workspaceId, contactId, {
    valorCents: (tag.valor_compra_cents as number | null) ?? null,
  });
}
