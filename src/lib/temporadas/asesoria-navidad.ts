import { choquesCon, type RangoOcupado } from "@/lib/integraciones/google/calendario";

/**
 * Regalo de Navidad 2026 (aprobado por Sebastian el 8 dic): 1 hora gratis con el
 * equipo de ingenieros para clientes con plan de pago activo.
 *
 * - Se agenda el 23 y el 24 de diciembre (hora de Bogota): esos dias sale la
 *   ventana emergente.
 * - Las sesiones son del 26 al 29 de diciembre, de 9 a 11 a. m. y de 2 a 5 p. m.
 * - Una sola por cuenta. El evento va al Google Calendar de Sebastian.
 *
 * Bogota es UTC-5 todo el año: las horas se escriben con -05:00.
 */
export const ASESORIA_NAVIDAD = {
  agendaDesde: "2026-12-23T00:00:00-05:00",
  /** Exclusivo: hasta el 24 a las 11:59:59 p. m. */
  agendaHasta: "2026-12-25T00:00:00-05:00",
  dias: ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"],
  horas: [9, 10, 14, 15, 16],
  duracionMin: 60,
  valorCop: 100_000,
} as const;

/** Dueño de la conexion de Google donde se crean los eventos (Sebastian). */
export const USUARIO_GOOGLE_ASESORIA = "8a5fe91c-d677-4631-83d3-210142b476ed";

export type Cupo = { inicio: string; fin: string };

export function enVentanaDeAgenda(ahoraMs: number = Date.now()): boolean {
  return ahoraMs >= Date.parse(ASESORIA_NAVIDAD.agendaDesde) && ahoraMs < Date.parse(ASESORIA_NAVIDAD.agendaHasta);
}

/** Todos los horarios posibles, en orden, en ISO (UTC). */
export function todosLosCupos(): Cupo[] {
  const cupos: Cupo[] = [];
  for (const dia of ASESORIA_NAVIDAD.dias) {
    for (const h of ASESORIA_NAVIDAD.horas) {
      const inicio = new Date(`${dia}T${String(h).padStart(2, "0")}:00:00-05:00`);
      const fin = new Date(inicio.getTime() + ASESORIA_NAVIDAD.duracionMin * 60_000);
      cupos.push({ inicio: inicio.toISOString(), fin: fin.toISOString() });
    }
  }
  return cupos;
}

/** Los horarios que siguen libres: sin choque en el calendario, sin reservar y por venir. */
export function cuposLibres(ocupados: RangoOcupado[], reservados: string[], ahoraMs: number = Date.now()): Cupo[] {
  const tomados = new Set(reservados.map((r) => new Date(r).toISOString()));
  return todosLosCupos().filter(
    (c) => Date.parse(c.inicio) > ahoraMs && !tomados.has(c.inicio) && choquesCon(ocupados, c.inicio, c.fin).length === 0
  );
}

export function esCupoValido(inicioIso: string): Cupo | null {
  const t = Date.parse(inicioIso);
  if (Number.isNaN(t)) return null;
  return todosLosCupos().find((c) => Date.parse(c.inicio) === t) ?? null;
}

/** "sábado 26 de diciembre · 9:00 a. m." en hora de Bogota. */
export function etiquetaDeCupo(inicioIso: string): { dia: string; hora: string } {
  const d = new Date(inicioIso);
  return {
    dia: d.toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" }),
    hora: d.toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }),
  };
}
