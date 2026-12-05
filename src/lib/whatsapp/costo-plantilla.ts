/**
 * Costo aproximado de enviar una plantilla de WhatsApp (5 dic 2026).
 *
 * Meta cobra por cada plantilla entregada, segun su categoria, y revisa las tarifas cada
 * trimestre. Estos valores son de la tarifa de Colombia en pesos (COP) y son una referencia:
 * el cobro real lo hace Meta en la cuenta de facturacion del cliente. Se actualizan aqui,
 * en un solo lugar, cuando Meta publique una tarifa nueva.
 */
export const TARIFA_PLANTILLA_COP = {
  MARKETING: 46,
  UTILITY: 3,
  AUTHENTICATION: 3,
} as const;

export type CategoriaPlantilla = keyof typeof TARIFA_PLANTILLA_COP;

export function esCategoriaConocida(categoria: string | null | undefined): categoria is CategoriaPlantilla {
  return !!categoria && categoria in TARIFA_PLANTILLA_COP;
}

/** Costo estimado en COP de enviar la plantilla a `contactos`. Null si no se conoce la categoria. */
export function costoEstimadoCop(categoria: string | null | undefined, contactos: number): number | null {
  if (!esCategoriaConocida(categoria)) return null;
  return Math.max(0, Math.round(contactos)) * TARIFA_PLANTILLA_COP[categoria];
}

export const NOMBRE_CATEGORIA: Record<CategoriaPlantilla, string> = {
  MARKETING: "marketing",
  UTILITY: "utilidad",
  AUTHENTICATION: "autenticación",
};
