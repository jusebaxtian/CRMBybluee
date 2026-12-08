import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { activarEspacioConPago } from "@/lib/billing/pagos-chat";

/**
 * Enlace de registro con promocion (0200), p. ej. /signup?promo=navidad.
 *
 * El codigo se guarda en una cookie (components/referidos/capturar-referido)
 * para que valga tambien si la persona se registra con Google, que da la vuelta
 * por /completar-registro. La fecha limite la revisa la base al aplicar: la
 * cookie sola no da nada.
 */
export const COOKIE_PROMO = "bbl_promo";

export function normalizarCodigoPromo(codigo: unknown): string | null {
  if (typeof codigo !== "string") return null;
  const limpio = codigo.trim().toLowerCase();
  return /^[a-z0-9-]{3,30}$/.test(limpio) ? limpio : null;
}

/**
 * Deja el espacio recien creado activo con el plan de la promocion por sus dias.
 * Nunca lanza: una falla aqui no debe impedir que la persona termine el registro.
 */
export async function aplicarPromoRegistro(admin: SupabaseClient, espacioId: string, codigo: unknown): Promise<boolean> {
  try {
    const limpio = normalizarCodigoPromo(codigo);
    if (!limpio) return false;
    const { data: promo } = await admin
      .from("promos_registro")
      .select("id, dias, plans(id, name, price_cents, currency, billing_cycle)")
      .eq("codigo", limpio)
      .eq("activo", true)
      .gt("vence_el", new Date().toISOString())
      .maybeSingle();
    const plan = promo?.plans as unknown as { id: string; name: string; price_cents: number; currency: string; billing_cycle: string } | null;
    if (!promo || !plan) return false;

    // Solo un espacio que todavia no tiene plan activo (recien creado).
    const { data: espacio } = await admin.from("workspaces").select("status, promo_registro_id").eq("id", espacioId).maybeSingle();
    if (!espacio || espacio.status === "active" || espacio.promo_registro_id) return false;

    const r = await activarEspacioConPago(admin, {
      workspaceId: espacioId,
      plan,
      amountCents: 0,
      proofPath: null,
      revisadoPor: null,
      diasDemo: Number(promo.dias),
    });
    if ("error" in r) {
      console.error("promo de registro: no se pudo activar el espacio:", r.error);
      return false;
    }
    await admin.from("workspaces").update({ promo_registro_id: promo.id }).eq("id", espacioId);
    return true;
  } catch (err) {
    console.error("aplicarPromoRegistro:", err);
    return false;
  }
}

/** Aplica la promocion guardada en el navegador y borra la cookie. */
export async function aplicarPromoDeLaCookie(admin: SupabaseClient, espacioId: string): Promise<void> {
  try {
    const jar = await cookies();
    const codigo = jar.get(COOKIE_PROMO)?.value;
    if (!codigo) return;
    await aplicarPromoRegistro(admin, espacioId, codigo);
    jar.delete(COOKIE_PROMO);
  } catch (err) {
    console.error("aplicarPromoDeLaCookie:", err);
  }
}
