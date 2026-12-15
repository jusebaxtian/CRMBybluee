import { choquesCon, type RangoOcupado } from "@/lib/integraciones/google/calendario";

/**
 * Mañanas de asesoria (pedido de Sebastian, 15 dic 2026): pagina publica
 * /asesorias para reservar 30 minutos con el.
 *
 * - 16, 17 y 18 de diciembre, de 7 a 11 a. m. (hora de Bogota).
 * - 30 minutos por persona y 5 de descanso: 7:00, 7:35, 8:10... 10:30 (7 por dia).
 * - La cita queda en su Google Calendar (con Meet) y en la Agenda del CRM.
 *
 * Para otra temporada basta con cambiar `dias`. Bogota es UTC-5 todo el año.
 */
export const ASESORIAS = {
  dias: ["2026-12-16", "2026-12-17", "2026-12-18"],
  desdeMin: 7 * 60,
  hastaMin: 11 * 60,
  duracionMin: 30,
  descansoMin: 5,
  /** Con menos anticipacion que esto, el horario ya no se ofrece. */
  anticipacionMin: 30,
} as const;

export const TIPOS = { nuevo: "Soy cliente nuevo", cliente: "Ya soy cliente" } as const;
export type TipoDePersona = keyof typeof TIPOS;

export type Horario = { inicio: string; fin: string };

const dos = (n: number) => String(n).padStart(2, "0");

/** Todos los horarios, en orden, en ISO (UTC). */
export function todosLosHorarios(): Horario[] {
  const lista: Horario[] = [];
  const { dias, desdeMin, hastaMin, duracionMin, descansoMin } = ASESORIAS;
  for (const dia of dias) {
    for (let m: number = desdeMin; m + duracionMin <= hastaMin; m += duracionMin + descansoMin) {
      const inicio = new Date(`${dia}T${dos(Math.floor(m / 60))}:${dos(m % 60)}:00-05:00`);
      lista.push({ inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + duracionMin * 60_000).toISOString() });
    }
  }
  return lista;
}

const aTiempo = (h: Horario, ahoraMs: number) => Date.parse(h.inicio) >= ahoraMs + ASESORIAS.anticipacionMin * 60_000;

/** Los que siguen libres: a tiempo, sin reservar y sin choque en el calendario. */
export function horariosLibres(ocupados: RangoOcupado[], reservados: string[], ahoraMs: number = Date.now()): Horario[] {
  const tomados = new Set(reservados.map((r) => Date.parse(r)));
  return todosLosHorarios().filter(
    (h) => aTiempo(h, ahoraMs) && !tomados.has(Date.parse(h.inicio)) && choquesCon(ocupados, h.inicio, h.fin).length === 0
  );
}

export function horarioValido(inicioIso: string, ahoraMs: number = Date.now()): Horario | null {
  const t = Date.parse(inicioIso);
  if (Number.isNaN(t)) return null;
  const h = todosLosHorarios().find((x) => Date.parse(x.inicio) === t);
  return h && aTiempo(h, ahoraMs) ? h : null;
}

export type DatosDeReserva = {
  inicio: string;
  nombre: string;
  correo: string;
  pais: string;
  telefono: string;
  tipo: string;
  motivo: string;
};

/**
 * Nombre apto para el titulo de la invitacion: sin enlaces ni simbolos. El
 * formulario es publico y Google manda la invitacion al correo que se escriba,
 * asi que no debe servir para enviarle enlaces a otra persona.
 */
export function limpiarNombre(nombre: string): string | null {
  const n = nombre.replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 80) return null;
  return /^[\p{L}\p{M}][\p{L}\p{M}\s'’-]*$/u.test(n) ? n : null;
}

export function limpiarMotivo(motivo: string): string | null {
  const m = motivo.replace(/(https?:\/\/|www\.)\S+/gi, "[enlace]").trim();
  return m.length >= 5 && m.length <= 500 ? m : null;
}

/** Descripcion de la cita: la misma en Google y en la Agenda (asi la sincronizacion no ve diferencias). */
export function descripcionDeAsesoria(d: {
  nombre: string;
  tipo: TipoDePersona;
  telefono: string;
  correo: string;
  motivo: string;
}): string {
  return [
    `Asesoría personalizada de ${ASESORIAS.duracionMin} minutos con Juanes, de Bybluee.`,
    "",
    `Nombre: ${d.nombre}`,
    `Tipo: ${TIPOS[d.tipo]}`,
    `WhatsApp: ${d.telefono}`,
    `Correo: ${d.correo}`,
    "",
    "Motivo de la reunión:",
    d.motivo,
    "",
    "Para cambiar la cita, escríbenos por WhatsApp.",
  ].join("\n");
}

const ZONA = { timeZone: "America/Bogota" } as const;
export const horaDe = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-CO", { ...ZONA, hour: "numeric", minute: "2-digit" });
export const diaLargo = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { ...ZONA, weekday: "long", day: "numeric", month: "long" });
/** "2026-12-16" en hora de Bogota. */
export const claveDeDia = (iso: string) => new Date(iso).toLocaleDateString("en-CA", ZONA);
