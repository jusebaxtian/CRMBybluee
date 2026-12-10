"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/admin";
import { MODULOS_TUTORIAL } from "@/lib/tutoriales/video";

function leer(formData: FormData) {
  const titulo = String(formData.get("titulo") ?? "").trim();
  const descripcion = String(formData.get("descripcion") ?? "").trim() || null;
  const url = String(formData.get("url") ?? "").trim();
  const modulo = String(formData.get("modulo") ?? "empezar");
  const duracion = String(formData.get("duracion") ?? "").trim() || null;
  const orden = Number(formData.get("orden") ?? 0) || 0;
  const cursoId = String(formData.get("cursoId") ?? "") || null;
  const enBienvenida = formData.get("enBienvenida") === "on";
  if (!titulo) return { error: "Escribe el título." };
  if (!/^https?:\/\//.test(url)) return { error: "La URL debe empezar por http:// o https://" };
  if (!MODULOS_TUTORIAL.some((m) => m.value === modulo)) return { error: "Módulo no válido." };
  if (enBienvenida && cursoId) {
    return { error: "Las lecciones de un curso de pago no pueden ir en la ventana de bienvenida: el cliente nuevo no las puede ver." };
  }
  return { datos: { titulo, descripcion, url, modulo, duracion, orden, curso_id: cursoId, en_bienvenida: enBienvenida } };
}

/** La ventana de bienvenida muestra maximo 3 videos. */
const MAX_EN_BIENVENIDA = 3;

async function cupoDeBienvenida(
  supabase: Awaited<ReturnType<typeof createClient>>,
  quiere: boolean,
  idActual: string | null
): Promise<string | null> {
  if (!quiere) return null;
  let consulta = supabase.from("tutoriales").select("id", { count: "exact", head: true }).eq("en_bienvenida", true);
  if (idActual) consulta = consulta.neq("id", idActual);
  const { count } = await consulta;
  if ((count ?? 0) >= MAX_EN_BIENVENIDA) {
    return `La ventana de bienvenida ya tiene ${MAX_EN_BIENVENIDA} videos. Quita uno antes de agregar otro.`;
  }
  return null;
}

export async function crearTutorial(_prev: unknown, formData: FormData) {
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const r = leer(formData);
  if ("error" in r) return { error: r.error };
  const sinCupo = await cupoDeBienvenida(supabase, r.datos.en_bienvenida, null);
  if (sinCupo) return { error: sinCupo };
  const { error } = await supabase.from("tutoriales").insert(r.datos);
  if (error) return { error: error.message };
  revalidatePath("/admin/tutoriales");
  revalidatePath("/dashboard/tutoriales");
  revalidatePath("/dashboard", "layout");
  return { success: true as const };
}

export async function actualizarTutorial(id: string, _prev: unknown, formData: FormData) {
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const r = leer(formData);
  if ("error" in r) return { error: r.error };
  const activo = formData.get("activo") === "on";
  const sinCupo = await cupoDeBienvenida(supabase, r.datos.en_bienvenida, id);
  if (sinCupo) return { error: sinCupo };
  const { error } = await supabase.from("tutoriales").update({ ...r.datos, activo }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/tutoriales");
  revalidatePath("/dashboard/tutoriales");
  revalidatePath("/dashboard", "layout");
  return { success: true as const };
}

export async function eliminarTutorial(id: string) {
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return { error: "No autorizado." };
  const { error } = await supabase.from("tutoriales").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/tutoriales");
  revalidatePath("/dashboard/tutoriales");
  revalidatePath("/dashboard", "layout");
  return { success: true as const };
}
