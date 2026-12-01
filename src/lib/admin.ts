import type { createClient } from "@/lib/supabase/server";

export async function isPlatformAdmin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.rpc("is_platform_admin");
  return data === true;
}

/** Equipo de soporte (0195): puede entrar en modo soporte a los espacios de los clientes. */
export async function esEquipoSoporte(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.rpc("es_equipo_soporte");
  return data === true;
}

/** ¿Quien llama esta atendiendo ESTE espacio ahora mismo como equipo de soporte? */
export async function soporteEn(supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string) {
  const { data } = await supabase.rpc("soporte_en", { p_workspace: workspaceId });
  return data === true;
}
