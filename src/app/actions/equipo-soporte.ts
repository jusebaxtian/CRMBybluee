"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { esEquipoSoporte, isPlatformAdmin } from "@/lib/admin";
import { IMPERSONATION_COOKIE } from "@/lib/workspace";

/**
 * Equipo de soporte (0195, 1 dic 2026): una persona de Bybluee (Santiago) entra
 * en modo soporte al espacio de cualquier cliente sin ser administrador de la
 * plataforma. La base le abre solo ese espacio por 4 horas y deja registro.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function entrarComoSoporte(workspaceId: string) {
  if (!UUID.test(workspaceId)) return;
  const supabase = await createClient();
  if (!(await esEquipoSoporte(supabase))) redirect("/dashboard");

  const { error } = await supabase.rpc("iniciar_soporte", { p_workspace: workspaceId });
  if (error) {
    console.error("equipo de soporte: no se pudo entrar:", error.message);
    redirect("/dashboard/soporte?error=1");
  }

  (await cookies()).set(IMPERSONATION_COOKIE, workspaceId, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 4, // igual que la sesion de soporte en la base
  });
  redirect("/dashboard");
}

export async function salirDeSoporte() {
  const supabase = await createClient();
  await supabase.rpc("terminar_soporte");
  (await cookies()).delete(IMPERSONATION_COOKIE);
  redirect("/dashboard/soporte");
}

/** Admin > Vendedores: darle o quitarle a alguien el acceso de soporte a los clientes. */
export async function cambiarAccesoDeSoporte(userId: string, activo: boolean) {
  if (!UUID.test(userId)) return { error: "Usuario no válido." };
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase
    .from("equipo_soporte")
    .upsert({ user_id: userId, activo, creado_por: user?.id ?? null }, { onConflict: "user_id" });
  if (error) return { error: error.message };
  // Al quitarlo, se le cierra tambien la sesion abierta (si tenia una).
  if (!activo) {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    await createAdminClient().from("sesiones_soporte").delete().eq("user_id", userId);
  }
  revalidatePath("/admin/vendedores");
  return { success: true as const };
}
