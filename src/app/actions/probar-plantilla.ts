"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/auth/with-workspace";
import { getEnabledModuleKeys } from "@/lib/entitlements";
import { espacioPausado } from "@/lib/billing/pausa";
import { normalizeWaId } from "@/lib/phone";
import { sendTemplateMessage } from "@/lib/whatsapp/graph";
import { motivoDelExceso, noSePuedeUsar } from "@/lib/whatsapp/limite-plantilla";
import { parametrosDePrueba } from "@/lib/whatsapp/prueba-plantilla";

/**
 * Manda UNA plantilla aprobada al numero que escriba la persona, para verla
 * llegar. No crea contacto ni chat: un numero de prueba no es un cliente.
 */
export async function probarPlantilla(entrada: {
  templateId: string;
  numero: string;
  lineaId?: string | null;
  datos?: string[];
  datoDelBoton?: string;
}): Promise<{ error: string } | { pruebaId: string | null; numero: string }> {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  if (!(await getEnabledModuleKeys(supabase, workspaceId)).includes("templates")) {
    return { error: "Tu plan no incluye plantillas." };
  }
  if (await espacioPausado(supabase, workspaceId)) {
    return { error: "Tu cuenta está pausada porque el plan venció. Renueva el plan para volver a enviar." };
  }

  const numero = normalizeWaId(String(entrada.numero ?? ""));
  if (!numero) return { error: "Escribe un número de WhatsApp válido, por ejemplo 300 123 4567." };

  const { data: plantilla } = await supabase
    .from("templates")
    .select("status, category, meta_template_name, language, body_text, variable_count, variables_origen, header_format, header_media_url, buttons, waba_id")
    .eq("id", entrada.templateId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!plantilla) return { error: "Plantilla no encontrada." };
  if (plantilla.status !== "APPROVED") return { error: "Solo se puede probar una plantilla aprobada por Meta." };
  if (noSePuedeUsar(plantilla.body_text)) return { error: motivoDelExceso(plantilla.body_text ?? "") };

  const conArchivo = plantilla.header_format && plantilla.header_format !== "TEXT";
  if (conArchivo && !plantilla.header_media_url) {
    return { error: "Primero sube el archivo del encabezado de esta plantilla." };
  }

  const params = parametrosDePrueba(plantilla, entrada.datos, entrada.datoDelBoton);
  if ("error" in params) return params;

  // Sale por una linea de la misma cuenta de WhatsApp: en otra, la plantilla no existe.
  let q = supabase
    .from("whatsapp_accounts")
    .select("phone_number_id, access_token")
    .eq("workspace_id", workspaceId)
    .neq("status", "frozen");
  if (plantilla.waba_id) q = q.eq("waba_id", plantilla.waba_id);
  if (entrada.lineaId) q = q.eq("id", entrada.lineaId);
  const { data: linea } = await q.order("connected_at").limit(1).maybeSingle();
  if (!linea) return { error: "La línea de esta plantilla no está conectada." };

  const admin = createAdminClient();

  // Si el numero ya es un contacto, se respeta que este bloqueado o que no quiera marketing.
  const { data: contacto } = await admin
    .from("contacts")
    .select("bloqueado_el, marketing_opt_out_at")
    .eq("workspace_id", workspaceId)
    .eq("wa_id", numero)
    .limit(1)
    .maybeSingle();
  if (contacto?.bloqueado_el) return { error: "Ese número está bloqueado en tus contactos. Prueba con otro." };
  if (contacto?.marketing_opt_out_at && plantilla.category === "MARKETING") {
    return { error: "Esa persona pidió no recibir marketing de tu negocio. Prueba con otro número." };
  }

  let waMessageId: string | undefined;
  try {
    const r = await sendTemplateMessage(
      linea.phone_number_id,
      linea.access_token,
      numero,
      plantilla.meta_template_name,
      plantilla.language,
      params.bodyParams,
      conArchivo
        ? { type: plantilla.header_format.toLowerCase() as "image" | "video" | "document", link: plantilla.header_media_url }
        : undefined,
      params.buttonUrlParam
    );
    waMessageId = r.messages?.[0]?.id;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se pudo enviar la prueba." };
  }

  // Ya salio: si no se puede anotar, solo se pierde el seguimiento de la entrega.
  if (!waMessageId) return { pruebaId: null, numero };
  const { data: prueba, error } = await admin
    .from("plantillas_pruebas")
    .insert({ workspace_id: workspaceId, wa_message_id: waMessageId })
    .select("id")
    .single();
  if (error) console.error("prueba de plantilla sin anotar:", error.message);
  await admin
    .from("plantillas_pruebas")
    .delete()
    .eq("workspace_id", workspaceId)
    .lt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString());
  return { pruebaId: (prueba?.id as string | undefined) ?? null, numero };
}

/** Lo ultimo que dijo Meta de la prueba: enviada, entregada, leida o fallida. */
export async function estadoDePrueba(pruebaId: string): Promise<{ estado: string; detalle: string | null } | null> {
  const ctx = await requireWorkspace();
  if ("error" in ctx) return null;
  const { data } = await createAdminClient()
    .from("plantillas_pruebas")
    .select("status, error_detail")
    .eq("id", pruebaId)
    .eq("workspace_id", ctx.workspaceId)
    .maybeSingle();
  return data ? { estado: data.status as string, detalle: (data.error_detail as string | null) ?? null } : null;
}
