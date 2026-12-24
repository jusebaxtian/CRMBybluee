import type { SupabaseClient } from "@supabase/supabase-js";

/** Guarda el espacio en el que la persona eligio "Explorar el CRM sin conectar". */
export const COOKIE_EXPLORAR = "explorar_sin_conectar";

/** true si el espacio no tiene ningun numero y esta persona (dueño o administrador) puede conectarlo. */
export async function faltaConectar(
  supabase: SupabaseClient,
  workspaceId: string | null,
  rol: string | null | undefined
): Promise<boolean> {
  if (!workspaceId || (rol !== "owner" && rol !== "admin")) return false;
  const { count, error } = await supabase
    .from("whatsapp_accounts")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  // Si la consulta falla no se asume que falta: taparle el CRM a quien ya esta conectado seria peor.
  return !error && count === 0;
}
