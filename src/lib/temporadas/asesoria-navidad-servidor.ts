import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type ReservaNavidad = { inicio: string; meetUrl: string | null; email: string };

/**
 * ¿A esta cuenta le toca el regalo de Navidad? Dueños y administradores de una
 * cuenta activa con plan de pago (sin DEMO ni planes de promocion como PRO
 * Navidad), nunca en modo soporte ni el administrador de la plataforma.
 */
export async function cuentaElegibleNavidad(
  supabase: SupabaseClient,
  p: { workspaceId: string | null; rol: string | null; esAdminPlataforma: boolean; enModoSoporte: boolean }
): Promise<boolean> {
  if (!p.workspaceId || p.esAdminPlataforma || p.enModoSoporte) return false;
  if (p.rol !== "owner" && p.rol !== "admin") return false;
  const { data: ws } = await supabase
    .from("workspaces")
    .select("status, access_disabled, plans(price_cents, is_demo, no_renovable)")
    .eq("id", p.workspaceId)
    .maybeSingle();
  const plan = ws?.plans as unknown as { price_cents: number; is_demo: boolean; no_renovable: boolean } | null;
  if (!ws || ws.status !== "active" || ws.access_disabled || !plan) return false;
  if (!(Number(plan.price_cents) > 0) || plan.is_demo || plan.no_renovable) return false;
  // espacio_pausado solo se puede llamar con la llave de servicio (0182).
  const { data: pausado } = await createAdminClient().rpc("espacio_pausado", { p_workspace: p.workspaceId });
  return !pausado;
}

export async function reservaNavidadDe(supabase: SupabaseClient, workspaceId: string): Promise<ReservaNavidad | null> {
  const { data } = await supabase
    .from("asesorias_navidad")
    .select("inicio, meet_url, email")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data ? { inicio: data.inicio as string, meetUrl: (data.meet_url as string | null) ?? null, email: data.email as string } : null;
}
