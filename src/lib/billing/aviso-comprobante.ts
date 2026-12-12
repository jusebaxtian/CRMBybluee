import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPushToUsers } from "@/lib/push/send";

const DIAS_VISIBLE = 7;

function pesos(cents: number) {
  return `$${Math.round(cents / 100).toLocaleString("es-CO")}`;
}

/**
 * Un cliente subio un comprobante de pago en Facturacion: aviso a cada
 * administrador de la plataforma en su campana (personal, en su espacio) y en
 * su celular, con boton directo a Admin > Pagos. Nunca lanza.
 */
export async function avisarComprobanteSubido(
  admin: SupabaseClient,
  d: { workspaceId: string; amountCents: number; planNombre: string | null }
) {
  try {
    const [{ data: espacio }, { data: admins }] = await Promise.all([
      admin.from("workspaces").select("name").eq("id", d.workspaceId).maybeSingle(),
      admin.from("platform_admins").select("user_id"),
    ]);
    const ids = (admins ?? []).map((a) => a.user_id as string);
    if (!ids.length) return;

    const nombre = (espacio?.name as string | undefined)?.trim() || "Un cliente";
    const titulo = `🧾 ${nombre} subió un soporte de pago`;
    const cuerpo = `Pago de ${pesos(d.amountCents)}${d.planNombre ? ` (plan ${d.planNombre})` : ""}. Revísalo y apruébalo en Pagos.`;
    const url = "/admin/payments";

    // La campana se arma por espacio: el aviso va al espacio de cada
    // administrador y solo lo ve esa persona (target_user_id).
    const { data: miembros } = await admin
      .from("workspace_members")
      .select("user_id, workspace_id, created_at")
      .in("user_id", ids)
      .order("created_at");
    const espacioDe = new Map<string, string>();
    for (const m of miembros ?? []) {
      if (!espacioDe.has(m.user_id as string)) espacioDe.set(m.user_id as string, m.workspace_id as string);
    }
    const filas = ids
      .filter((id) => espacioDe.has(id))
      .map((id) => ({
        title: titulo,
        body: cuerpo,
        scope: "workspace",
        target_workspace_id: espacioDe.get(id),
        target_user_id: id,
        cta_label: "Ver pagos",
        cta_url: url,
        ends_at: new Date(Date.now() + DIAS_VISIBLE * 86_400_000).toISOString(),
      }));
    if (filas.length) {
      const { error } = await admin.from("notifications").insert(filas);
      if (error) console.error("comprobante de pago: no se pudo crear el aviso de la campana", error.message);
    }

    await sendPushToUsers(admin as Parameters<typeof sendPushToUsers>[0], ids, {
      title: titulo,
      body: cuerpo,
      url,
      tag: `pago-${d.workspaceId}-${Date.now()}`,
    });
  } catch (err) {
    console.error("comprobante de pago: no se pudo avisar", err);
  }
}
