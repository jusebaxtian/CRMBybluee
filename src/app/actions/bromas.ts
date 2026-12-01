"use server";

import { createClient } from "@/lib/supabase/server";
import { getImpersonatedWorkspaceId, getWorkspaceId } from "@/lib/workspace";
import { isPlatformAdmin } from "@/lib/admin";
import { BROMA_INOCENTES } from "@/lib/temporadas/temporadas";

/**
 * Deja constancia de que la persona ya vio la broma de los Santos Inocentes,
 * para que no le vuelva a salir (ni al recargar ni en otro dispositivo). En
 * modo soporte no marca nada: la broma es del cliente, no del administrador.
 */
export async function marcarBromaVista(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  if ((await isPlatformAdmin(supabase)) && (await getImpersonatedWorkspaceId())) return;
  const workspaceId = await getWorkspaceId(supabase);
  const { error } = await supabase
    .from("bromas_vistas")
    .upsert({ user_id: user.id, broma: BROMA_INOCENTES, workspace_id: workspaceId ?? null }, { onConflict: "user_id,broma", ignoreDuplicates: true });
  if (error) console.error("broma inocentes: no se pudo marcar como vista:", error.message);
}
