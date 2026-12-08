"use server";

import { createClient } from "@/lib/supabase/server";
import { normalizarCodigoPromo } from "@/lib/billing/promo-registro";

export type PromoRegistro = { nombre: string; plan_name: string; dias: number; vence_el: string };

/** Para el aviso de la pantalla de registro: la promocion, si esta vigente. */
export async function leerPromoRegistro(codigo: string): Promise<PromoRegistro | null> {
  const limpio = normalizarCodigoPromo(codigo);
  if (!limpio) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("promo_registro_publica", { p_codigo: limpio });
  const fila = (data as PromoRegistro[] | null)?.[0];
  return fila ?? null;
}
