"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getImpersonatedWorkspaceId, getWorkspaceId, getWorkspaceRole } from "@/lib/workspace";

/** Marca el video de "Primeros pasos" como visto. En modo soporte no cuenta: lo vio el equipo, no el cliente. */
export async function marcarVideoVisto() {
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  if (!workspaceId || (await getImpersonatedWorkspaceId())) return;
  const rol = await getWorkspaceRole(supabase, workspaceId);
  if (rol !== "owner" && rol !== "admin") return;
  await createAdminClient()
    .from("workspaces")
    .update({ primeros_pasos_video_el: new Date().toISOString() })
    .eq("id", workspaceId)
    .is("primeros_pasos_video_el", null);
  revalidatePath("/dashboard");
}
