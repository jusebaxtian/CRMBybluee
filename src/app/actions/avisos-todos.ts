"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspaceRole } from "@/lib/auth/with-workspace";

const SIN_PERMISO = "Solo el dueño o un administrador puede recibir los avisos de todos los chats.";

async function contexto() {
  const ctx = await requireWorkspaceRole(["owner", "admin"], SIN_PERMISO);
  if ("error" in ctx) return null;
  const {
    data: { user },
  } = await ctx.supabase.auth.getUser();
  if (!user) return null;
  return { workspaceId: ctx.workspaceId, userId: user.id };
}

/** null = esta persona no es dueno ni administrador (no se le muestra la casilla). */
export async function leerAvisarTodosLosChats(): Promise<boolean | null> {
  const c = await contexto();
  if (!c) return null;
  const { data } = await createAdminClient()
    .from("workspace_members")
    .select("avisar_todos_los_chats")
    .eq("workspace_id", c.workspaceId)
    .eq("user_id", c.userId)
    .maybeSingle();
  return Boolean(data?.avisar_todos_los_chats);
}

export async function cambiarAvisarTodosLosChats(activo: boolean): Promise<{ error?: string }> {
  const c = await contexto();
  if (!c) return { error: SIN_PERMISO };
  const { error } = await createAdminClient()
    .from("workspace_members")
    .update({ avisar_todos_los_chats: activo })
    .eq("workspace_id", c.workspaceId)
    .eq("user_id", c.userId);
  return error ? { error: "No se pudo guardar. Intenta de nuevo." } : {};
}
