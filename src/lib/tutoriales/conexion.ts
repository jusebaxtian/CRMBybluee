import type { SupabaseClient } from "@supabase/supabase-js";

/** La capacitacion que el administrador eligio para mostrar junto a "Conectar WhatsApp" (0213). */
export type TutorialDeConexion = { id: string; duracion: string | null };

export async function tutorialDeConexion(supabase: SupabaseClient): Promise<TutorialDeConexion | null> {
  const { data } = await supabase
    .from("tutoriales")
    .select("id, duracion")
    .eq("para_conectar", true)
    .eq("activo", true)
    .is("curso_id", null)
    .maybeSingle();
  return data ? { id: data.id as string, duracion: (data.duracion as string | null) ?? null } : null;
}
