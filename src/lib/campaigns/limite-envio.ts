/**
 * Limite de envios de Meta para una campaña de plantilla (9 dic 2026).
 *
 * Meta deja escribir primero (con plantilla) a una cantidad de personas
 * distintas cada 24 h segun el tramo del negocio: 250, 1.000, 2.000... Si una
 * campaña pasa de ese numero, Meta rechaza el resto. Y aunque no pase, mandar
 * cerca del tope baja la calidad de la linea y la expone a bloqueos.
 *
 * Por eso: por encima del limite la campaña no se crea, y se recomienda
 * quedarse entre el 40 % y el 60 % del limite (250 -> 100 a 150; 2.000 -> 800
 * a 1.200). Los mensajes libres no cuentan: van a quien ya escribio.
 */

/** Tramo de mensajeria de Meta -> personas distintas por 24 h. Sin limite = null. */
export const LIMITE_POR_TRAMO: Record<string, number | null> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1_000,
  TIER_2K: 2_000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: null,
};

export const RECOMENDADO_MIN_PCT = 0.4;
export const RECOMENDADO_MAX_PCT = 0.6;

export type LimiteDeLinea =
  /** Meta no respondio o la linea no tiene tramo: no se bloquea. */
  | { tipo: "desconocido" }
  | { tipo: "sin_limite" }
  | { tipo: "limite"; limite: number; usadoHoy: number };

export type EvaluacionLimite = {
  estado: "desconocido" | "sin_limite" | "recomendado" | "alto" | "excede";
  limite: number | null;
  recomendadoMin: number | null;
  recomendadoMax: number | null;
  /** Personas a las que ya se les escribio primero en las ultimas 24 h. */
  usadoHoy: number;
  /** Lo que queda del limite hoy. */
  disponibleHoy: number | null;
};

export function rangoRecomendado(limite: number): { min: number; max: number } {
  return { min: Math.floor(limite * RECOMENDADO_MIN_PCT), max: Math.floor(limite * RECOMENDADO_MAX_PCT) };
}

export function evaluarLimite(linea: LimiteDeLinea, destinatarios: number): EvaluacionLimite {
  if (linea.tipo !== "limite") {
    return {
      estado: linea.tipo,
      limite: null,
      recomendadoMin: null,
      recomendadoMax: null,
      usadoHoy: 0,
      disponibleHoy: null,
    };
  }
  const { min, max } = rangoRecomendado(linea.limite);
  const usadoHoy = Math.max(0, linea.usadoHoy);
  return {
    estado: destinatarios > linea.limite ? "excede" : destinatarios > max ? "alto" : "recomendado",
    limite: linea.limite,
    recomendadoMin: min,
    recomendadoMax: max,
    usadoHoy,
    disponibleHoy: Math.max(0, linea.limite - usadoHoy),
  };
}

const n = (x: number) => x.toLocaleString("es-CO");

/** Mensaje de error cuando la campaña pasa el limite; null si se puede crear. */
export function errorDeLimite(linea: LimiteDeLinea, destinatarios: number): string | null {
  const ev = evaluarLimite(linea, destinatarios);
  if (ev.estado !== "excede" || ev.limite === null) return null;
  return (
    `Esta campaña va para ${n(destinatarios)} contactos y tu límite en Meta es de ${n(ev.limite)} por día. ` +
    `Meta no deja pasar de ese número. Lo recomendado es máximo ${n(ev.recomendadoMin!)} a ${n(ev.recomendadoMax!)}: ` +
    "divide la audiencia en varias campañas (por etiqueta, etapa o fecha) y envíalas en días distintos."
  );
}
