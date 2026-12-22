"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceRole } from "@/lib/auth/with-workspace";
import { LARGO_MAXIMO_SALUDO } from "@/lib/whatsapp/saludo-pendiente-texto";

/** Guarda el saludo para cuando el primer mensaje llega vacio (0212). Solo dueño o administrador. */
export async function guardarSaludoPendiente(entrada: { activo: boolean; texto: string }) {
  const ctx = await requireWorkspaceRole(["owner", "admin"], "Solo el dueño o un administrador puede cambiar este saludo.");
  if ("error" in ctx) return { error: ctx.error };
  const { supabase, workspaceId } = ctx;

  const texto = entrada.texto.trim();
  if (texto.length > LARGO_MAXIMO_SALUDO) return { error: `El saludo puede tener hasta ${LARGO_MAXIMO_SALUDO} caracteres.` };

  const { error } = await supabase
    .from("workspaces")
    .update({ saludo_pendiente_activo: entrada.activo, saludo_pendiente_texto: texto || null })
    .eq("id", workspaceId);
  if (error) return { error: "No se pudo guardar el saludo." };
  revalidatePath("/dashboard/settings");
  return { success: true as const };
}
