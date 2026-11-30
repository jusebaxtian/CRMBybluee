import type { createAdminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/push/send";

type Supabase = ReturnType<typeof createAdminClient>;

const DIAS_VISIBLE_AVISO = 3;

// Enlaces de videollamada: la IA no puede entrar a ninguna. El 30 nov 2026 una
// clienta mando la invitacion de Google Meet y Juanes contesto "ya me conecto";
// nadie se conecto y nadie se entero.
const ENLACE_DE_REUNION = /(meet\.google\.com|zoom\.us\/|teams\.microsoft\.com|teams\.live\.com|whereby\.com|calendly\.com)/i;
const PIDE_REUNION = [
  /\breuni[oó]n(es)?\b/i,
  /\bvideo\s*-?\s*llamada\b/i,
  /\bllamada\b/i,
  /\bll[aá]m(ame|enme|arme|arnos|ennos)\b/i,
  /\bagend(ar|amos|emos|a(r)?me)\b/i,
  // "demo" sola no: hay un plan DEMO y preguntar por la cuenta demo no es pedir reunion.
  /\bdemo\s+en\s+vivo\b/i,
  /\bdemostraci[oó]n\b/i,
];

/** El cliente pide una reunion, llamada o demo, o manda un enlace para unirse a una. */
export function clientePideReunion(texto: string): boolean {
  if (ENLACE_DE_REUNION.test(texto)) return true;
  return PIDE_REUNION.some((p) => p.test(texto));
}

/** Lo que dice el vendedor al pasar la reunion a una persona. No afirma ser humano ni promete hora. */
export const MENSAJE_REUNION_A_PERSONA =
  "¡Perfecto! 🙌 Le paso tu solicitud a una persona de nuestro equipo para coordinar la reunión. En un momento te escriben por aquí.";

/**
 * Aviso de que la IA paso un chat a una persona (30 nov 2026): antes solo
 * sonaba en una pestana abierta del CRM, y un chat listo para pagar quedo
 * horas sin que nadie lo viera. Va a la campana y al celular del asesor del
 * chat y de los duenos/administradores del espacio.
 */
export async function avisarPasoAHumano(
  supabase: Supabase,
  d: { workspaceId: string; conversationId: string; contactId: string; motivo: string }
): Promise<void> {
  try {
    const [{ data: conversacion }, { data: admins }, { data: contacto }] = await Promise.all([
      supabase.from("conversations").select("assigned_agent_id").eq("id", d.conversationId).maybeSingle(),
      supabase.from("workspace_members").select("user_id").eq("workspace_id", d.workspaceId).in("role", ["owner", "admin"]),
      supabase.from("contacts").select("name, wa_id").eq("id", d.contactId).maybeSingle(),
    ]);
    const destinatarios = new Set((admins ?? []).map((a) => a.user_id as string));
    if (conversacion?.assigned_agent_id) destinatarios.add(conversacion.assigned_agent_id as string);
    if (destinatarios.size === 0) return;

    const cliente = (contacto?.name as string | null)?.trim() || (contacto?.wa_id as string | null) || "Un cliente";
    const titulo = `🙋 ${cliente} necesita a una persona`;
    const cuerpo = `La IA pasó el chat a atención humana: ${d.motivo}`;
    const url = `/dashboard/inbox/${d.conversationId}`;
    const ids = [...destinatarios];

    const { error } = await supabase.from("notifications").insert(
      ids.map((userId) => ({
        title: titulo,
        body: cuerpo,
        scope: "workspace",
        target_workspace_id: d.workspaceId,
        target_user_id: userId,
        cta_label: "Ir al chat",
        cta_url: url,
        ends_at: new Date(Date.now() + DIAS_VISIBLE_AVISO * 24 * 60 * 60 * 1000).toISOString(),
      }))
    );
    if (error) console.error("paso a humano: no se pudo crear el aviso:", error.message);
    await sendPushToUsers(supabase, ids, { title: titulo, body: cuerpo, url, conversationId: d.conversationId, tag: `humano-${d.conversationId}` });
  } catch (err) {
    console.error(`paso a humano: aviso fallido (workspace=${d.workspaceId}):`, err instanceof Error ? err.message : err);
  }
}
