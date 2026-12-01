"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/admin";
import { esIpInterna, esIpValida } from "@/lib/seguridad/ip-bloqueada";

/** Admin > Workspaces: bloquear una IP (0196). Desde ella no se abre nada del CRM. */
export async function bloquearIp(ip: string, workspaceId: string | null, motivo?: string) {
  const limpia = ip.trim();
  if (!esIpValida(limpia)) return { error: "Esa IP no es válida." };
  if (esIpInterna(limpia)) return { error: "Esa IP es de la red interna del servidor: bloquearla dejaría a todos sin acceso." };
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("ips_bloqueadas")
    .upsert({ ip: limpia, workspace_id: workspaceId, motivo: motivo?.trim() || null, creado_por: user?.id ?? null }, { onConflict: "ip" });
  if (error) return { error: error.message };
  revalidatePath("/admin");
  if (workspaceId) revalidatePath(`/admin/workspaces/${workspaceId}`);
  return { success: true as const };
}

export async function desbloquearIp(ip: string, workspaceId: string | null) {
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const { error } = await supabase.from("ips_bloqueadas").delete().eq("ip", ip.trim());
  if (error) return { error: error.message };
  revalidatePath("/admin");
  if (workspaceId) revalidatePath(`/admin/workspaces/${workspaceId}`);
  return { success: true as const };
}
