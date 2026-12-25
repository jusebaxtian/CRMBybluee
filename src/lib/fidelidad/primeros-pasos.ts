import type { SupabaseClient } from "@supabase/supabase-js";
import { fechaBogota } from "@/lib/fidelidad/etapas";
import { CODIGO_NAVIDAD, enMesDeRegalo } from "@/lib/fidelidad/ruta-navidad";

export type Avance = { lineas: number; ia_activa: boolean; chats: number; respuestas: number; campanas: number };
const SIN_AVANCE: Avance = { lineas: 0, ia_activa: false, chats: 0, respuestas: 0, campanas: 0 };

export type ClavePaso = "video" | "conectar" | "ia" | "responder" | "campana";
export type Paso = { clave: ClavePaso; titulo: string; hecho: boolean };

/** Los cinco pasos, en orden, con lo que ya se cumplio. */
export function pasosDe(a: Avance, videoVisto: boolean): Paso[] {
  return [
    { clave: "video", titulo: "Mira el video de bienvenida", hecho: videoVisto },
    { clave: "conectar", titulo: "Conecta tu WhatsApp", hecho: a.lineas > 0 },
    { clave: "ia", titulo: "Activa tu agente de IA", hecho: a.ia_activa },
    { clave: "responder", titulo: "Responde tu primer chat", hecho: a.respuestas > 0 },
    { clave: "campana", titulo: "Lanza tu primera campaña", hecho: a.campanas > 0 },
  ];
}

/** Necesita el cliente de servicio: la funcion no se puede llamar desde el navegador. */
export async function cargarAvance(admin: SupabaseClient, workspaceId: string, desde: string): Promise<Avance> {
  const { data, error } = await admin.rpc("avance_primeros_pasos", { p_workspace: workspaceId, p_desde: desde }).maybeSingle();
  if (error) console.error("primeros pasos: no se pudo leer el avance", error.message);
  return (data as Avance | null) ?? SIN_AVANCE;
}

export type CuentaNavidad = {
  id: string;
  nombre: string;
  contactoId: string | null;
  creada: string;
  vencimiento: string;
  videoVisto: boolean;
};

/**
 * Las cuentas que estan HOY en su mes de regalo de Navidad. Quien compro un plan
 * o ya vencio no aparece. Con `workspaceId` se pregunta solo por ese espacio.
 */
export async function cuentasDeNavidad(admin: SupabaseClient, workspaceId?: string, ahora: Date = new Date()): Promise<CuentaNavidad[]> {
  const { data: promo } = await admin.from("promos_registro").select("id, plan_id").eq("codigo", CODIGO_NAVIDAD).maybeSingle();
  if (!promo) return [];
  let consulta = admin
    .from("workspaces")
    .select("id, name, status, access_disabled, created_at, cliente_contact_id, primeros_pasos_video_el, subscriptions(current_period_end)")
    .eq("promo_registro_id", promo.id)
    .eq("plan_id", promo.plan_id);
  if (workspaceId) consulta = consulta.eq("id", workspaceId);
  const { data } = await consulta.order("created_at");
  const hoy = fechaBogota(ahora);
  const salida: CuentaNavidad[] = [];
  for (const w of data ?? []) {
    const fin = ((w.subscriptions ?? []) as { current_period_end: string | null }[])
      .map((s) => s.current_period_end)
      .filter((f): f is string => !!f)
      .map((f) => fechaBogota(new Date(f)))
      .sort()
      .pop();
    if (!fin || !enMesDeRegalo({ estado: w.status, accesoDesactivado: !!w.access_disabled, vencimiento: fin }, hoy)) continue;
    salida.push({
      id: w.id,
      nombre: w.name,
      contactoId: w.cliente_contact_id,
      creada: w.created_at,
      vencimiento: fin,
      videoVisto: !!w.primeros_pasos_video_el,
    });
  }
  return salida;
}
