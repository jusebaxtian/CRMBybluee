import { choquesCon, type RangoOcupado } from "@/lib/integraciones/google/calendario";
import { esFestivo } from "@/lib/agenda/festivos";
import { bogotaAIso, correoValido, isoABogotaLocal, sumarMinutos, textoDeFecha } from "@/lib/agenda/tiempo";

/**
 * Citas que agenda el agente de IA (18 dic 2026, migracion 0207). Todo lo puro:
 * la configuracion, los horarios, la orden que escribe la IA y los textos.
 *
 * Reparto de trabajo: la IA SOLO entiende que quiere el cliente y llena un
 * formulario con la accion (FORMATO_DE_CITAS, obligatorio en GPT y en Claude). Los horarios libres, la reserva y la confirmacion los hace y
 * los escribe el servidor. Asi la IA no puede inventar una hora ni confirmar una
 * cita que no existe, y nada del calendario de Google llega al proveedor de IA
 * (es lo que se le prometio a Google en la verificacion).
 */

export type Franja = { desde: string; hasta: string };
export type Servicio = { nombre: string; minutos: number };
export type ConfigDeAgenda = {
  /** Franjas de atencion por dia: "0" domingo ... "6" sabado. Sin franjas, no se atiende. */
  horario: Record<string, Franja[]>;
  servicios: Servicio[];
  /** Descanso entre una cita y otra. */
  margenMin: number;
  /** Con cuanta anticipacion minima se puede reservar. */
  anticipacionMin: number;
  /** Hasta cuantos dias adelante se ofrece. */
  diasAdelante: number;
  atiendeFestivos: boolean;
  conMeet: boolean;
  pedirCorreo: boolean;
  /** Direccion o indicaciones que van en la confirmacion. */
  lugar: string;
  /** Que datos pedir antes de agendar, ademas del nombre. */
  datos: string;
  /** Minutos antes de la cita en que se le recuerda al cliente (0208). 0 = sin recordatorio. */
  recordatorioMin: number;
};

export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const MANANA: Franja = { desde: "08:00", hasta: "12:00" };
const TARDE: Franja = { desde: "14:00", hasta: "18:00" };

export const CONFIG_INICIAL: ConfigDeAgenda = {
  horario: { "1": [MANANA, TARDE], "2": [MANANA, TARDE], "3": [MANANA, TARDE], "4": [MANANA, TARDE], "5": [MANANA, TARDE], "6": [], "0": [] },
  servicios: [{ nombre: "Cita de valoración", minutos: 30 }],
  margenMin: 0,
  anticipacionMin: 120,
  diasAdelante: 14,
  atiendeFestivos: false,
  conMeet: false,
  pedirCorreo: false,
  lugar: "",
  datos: "",
  recordatorioMin: 60,
};

export const RECORDATORIO_MINIMO = 10;
export const RECORDATORIO_MAXIMO = 7 * 1440;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutosDe = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const dos = (n: number) => String(n).padStart(2, "0");

function entero(v: unknown, min: number, max: number, porDefecto: number): number {
  const n = Math.round(Number(v));
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : porDefecto;
}

/** Lo que haya guardado, completo y dentro de limites. Nunca lanza. */
export function leerConfig(crudo: unknown): ConfigDeAgenda {
  const c = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
  const guardado = c.horario && typeof c.horario === "object" ? (c.horario as Record<string, unknown>) : null;
  const horario: Record<string, Franja[]> = {};
  for (let d = 0; d < 7; d++) {
    if (!guardado) {
      horario[d] = CONFIG_INICIAL.horario[d];
      continue;
    }
    const franjas = Array.isArray(guardado[d]) ? (guardado[d] as Franja[]) : [];
    horario[d] = franjas
      .filter((f) => HORA.test(f?.desde ?? "") && HORA.test(f?.hasta ?? "") && f.desde < f.hasta)
      .map((f) => ({ desde: f.desde, hasta: f.hasta }))
      .sort((a, b) => a.desde.localeCompare(b.desde))
      .slice(0, 3);
  }
  const servicios = (Array.isArray(c.servicios) ? (c.servicios as Servicio[]) : [])
    .map((s) => ({ nombre: limpio(s?.nombre, 60), minutos: entero(s?.minutos, 10, 480, 30) }))
    .filter((s) => s.nombre)
    .slice(0, 15);
  return {
    horario,
    servicios: servicios.length > 0 ? servicios : CONFIG_INICIAL.servicios,
    margenMin: entero(c.margenMin, 0, 120, 0),
    anticipacionMin: entero(c.anticipacionMin, 0, 10_080, CONFIG_INICIAL.anticipacionMin),
    diasAdelante: entero(c.diasAdelante, 1, 60, CONFIG_INICIAL.diasAdelante),
    atiendeFestivos: c.atiendeFestivos === true,
    conMeet: c.conMeet === true,
    pedirCorreo: c.pedirCorreo === true,
    lugar: String(c.lugar ?? "").trim().slice(0, 300),
    datos: String(c.datos ?? "").trim().slice(0, 300),
    recordatorioMin: c.recordatorioMin === 0 ? 0 : entero(c.recordatorioMin, RECORDATORIO_MINIMO, RECORDATORIO_MAXIMO, CONFIG_INICIAL.recordatorioMin),
  };
}

/** Que le falta a la configuracion para poder encenderse, o null. */
export function errorDeConfig(c: ConfigDeAgenda): string | null {
  const franjas = Object.values(c.horario).flat();
  if (franjas.length === 0) return "Marca al menos un día y un horario de atención para las citas.";
  for (const lista of Object.values(c.horario)) {
    if (lista.some((f, i) => i > 0 && f.desde < lista[i - 1].hasta)) return "Hay horarios de atención que se cruzan en un mismo día.";
  }
  const masLarga = Math.max(...franjas.map((f) => minutosDe(f.hasta) - minutosDe(f.desde)));
  const noCabe = c.servicios.find((s) => s.minutos > masLarga);
  if (noCabe) return `"${noCabe.nombre}" dura más que cualquiera de tus horarios de atención.`;
  return null;
}

/** Texto de una linea, sin enlaces ni signos que rompan la orden o el titulo. */
function limpio(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/(https?:\/\/|www\.)\S+/gi, "")
    .replace(/[|[\]<>*_~`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** El servicio que nombro la IA; si no coincide con ninguno, el primero de la lista. */
export function servicioDe(c: ConfigDeAgenda, nombre?: string | null): Servicio {
  const n = sinTildes(nombre ?? "");
  if (!n) return c.servicios[0];
  return (
    c.servicios.find((s) => sinTildes(s.nombre) === n) ??
    c.servicios.find((s) => sinTildes(s.nombre).includes(n) || n.includes(sinTildes(s.nombre))) ??
    c.servicios[0]
  );
}

// ── Horarios ────────────────────────────────────────────────────────────────

export const diaDe = (iso: string) => isoABogotaLocal(iso).slice(0, 10);
const diaDeLaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const sumarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Desde cuando hasta cuando hay que mirar el calendario. */
export function rangoDeBusqueda(c: ConfigDeAgenda, ahoraMs: number): { desde: string; hasta: string } {
  const hoy = diaDe(new Date(ahoraMs).toISOString());
  return { desde: new Date(ahoraMs).toISOString(), hasta: bogotaAIso(`${sumarDias(hoy, c.diasAdelante + 1)}T00:00`)! };
}

const aIso = (dia: string, m: number) => bogotaAIso(`${dia}T${dos(Math.floor(m / 60))}:${dos(m % 60)}`)!;

/** Si un servicio cabe en esa hora exacta: dentro del horario, con anticipacion y sin chocar con nada. */
export function estaLibre(c: ConfigDeAgenda, servicio: Servicio, ocupados: RangoOcupado[], ahoraMs: number, inicio: string): boolean {
  const local = isoABogotaLocal(inicio);
  const dia = local.slice(0, 10);
  const hoy = diaDe(new Date(ahoraMs).toISOString());
  if (dia < hoy || dia > sumarDias(hoy, c.diasAdelante)) return false;
  if (!c.atiendeFestivos && esFestivo(dia)) return false;
  if (Date.parse(inicio) < ahoraMs + c.anticipacionMin * 60_000) return false;
  const m = minutosDe(local.slice(11, 16));
  if (m % 5 !== 0) return false;
  if (!(c.horario[diaDeLaSemana(dia)] ?? []).some((f) => m >= minutosDe(f.desde) && m + servicio.minutos <= minutosDe(f.hasta))) return false;
  return choquesCon(ocupados, sumarMinutos(inicio, -c.margenMin), sumarMinutos(inicio, servicio.minutos + c.margenMin)).length === 0;
}

/**
 * Los inicios libres que se ofrecen (ISO), en orden y sin que se pisen entre
 * ellos. Van en horas redondas: con 30 minutos y 5 de descanso salen 2:00, 2:45
 * y 3:30, no 2:35 y 3:10. Si el cliente pide otra hora, decide `estaLibre`.
 */
export function horariosLibres(c: ConfigDeAgenda, servicio: Servicio, ocupados: RangoOcupado[], ahoraMs: number): string[] {
  const hoy = diaDe(new Date(ahoraMs).toISOString());
  const largo = servicio.minutos + c.margenMin;
  const paso = largo % 15 !== 0 && largo % 10 === 0 ? 10 : 15;
  const libres: string[] = [];
  for (let i = 0; i <= c.diasAdelante; i++) {
    const dia = sumarDias(hoy, i);
    for (const f of c.horario[diaDeLaSemana(dia)] ?? []) {
      let m = minutosDe(f.desde);
      while (m + servicio.minutos <= minutosDe(f.hasta)) {
        const inicio = aIso(dia, m);
        const libre = estaLibre(c, servicio, ocupados, ahoraMs, inicio);
        if (libre) libres.push(inicio);
        m += libre ? Math.ceil(largo / paso) * paso : paso;
      }
    }
  }
  return libres;
}

export type Jornada = "manana" | "tarde";
const jornadaDe = (iso: string): Jornada => (Number(isoABogotaLocal(iso).slice(11, 13)) < 12 ? "manana" : "tarde");

/** N elementos repartidos a lo largo de la lista (primero, medio, ultimo). */
function repartidos<T>(lista: T[], n: number): T[] {
  if (lista.length <= n) return lista;
  return Array.from({ length: n }, (_, i) => lista[Math.round((i * (lista.length - 1)) / (n - 1))]);
}

/** Maximo de filas que acepta la lista de WhatsApp. */
export const MAX_OPCIONES = 10;

/**
 * Que horarios ofrecer. Un dia pedido: hasta 10 de ese dia. Sin dia: 3 de cada
 * uno de los 3 primeros dias con cupo. Si lo pedido no tiene cupo, se ofrece lo
 * mas cercano y `exacto` queda en false.
 */
export function elegirOferta(libres: string[], pedido: { dia?: string | null; jornada?: Jornada | null }): { opciones: string[]; exacto: boolean } {
  const deJornada = pedido.jornada ? libres.filter((h) => jornadaDe(h) === pedido.jornada) : libres;
  if (pedido.dia) {
    const delDia = deJornada.filter((h) => diaDe(h) === pedido.dia);
    if (delDia.length > 0) return { opciones: repartidos(delDia, MAX_OPCIONES), exacto: true };
  }
  const base = deJornada.length > 0 ? deJornada : libres;
  // Con un dia pedido sin cupo, desde ese dia en adelante; si no queda nada, desde el principio.
  const desdeElDia = pedido.dia ? base.filter((h) => diaDe(h) > pedido.dia!) : base;
  const lista = desdeElDia.length > 0 ? desdeElDia : base;
  const dias = [...new Set(lista.map(diaDe))].slice(0, 3);
  return {
    opciones: dias.flatMap((d) => repartidos(lista.filter((h) => diaDe(h) === d), 3)),
    exacto: !pedido.dia && (!pedido.jornada || deJornada.length > 0),
  };
}

// ── La orden de la IA ───────────────────────────────────────────────────────

export type OrdenDeCita = {
  accion: "horarios" | "agendar" | "cambiar" | "cancelar" | "consultar" | "confirmar";
  /** "2026-12-19", si la fecha es valida. */
  dia: string | null;
  /** "15:00", si la hora es valida. */
  hora: string | null;
  jornada: Jornada | null;
  opcion: number | null;
  servicio: string | null;
  nombre: string | null;
  correo: string | null;
  datos: string | null;
};

const ACCIONES = ["ninguna", "horarios", "agendar", "cambiar", "cancelar", "consultar", "confirmar", "pasar_a_persona"] as const;

/**
 * El formulario que la IA llena en cada respuesta. Antes la orden iba escrita
 * dentro del texto y los modelos economicos la olvidaban o la escribian mal;
 * asi el proveedor obliga a decidir siempre una accion. Todo es texto (vacio si
 * no aplica) para que el mismo esquema sirva en OpenAI y en Anthropic.
 */
export const FORMATO_DE_CITAS = {
  nombre: "respuesta_del_agente",
  esquema: {
    type: "object",
    additionalProperties: false,
    properties: {
      analisis: { type: "string", description: "Nota interna, muy breve: qué quiere el cliente, qué horario eligió y qué datos faltan. El cliente no la ve." },
      accion: { type: "string", enum: [...ACCIONES], description: "Lo que debe hacer el sistema ahora mismo." },
      dia: { type: "string", description: "Fecha AAAA-MM-DD que pidió o eligió el cliente, o vacío." },
      hora: { type: "string", description: "Hora de 24 horas HH:MM que pidió o eligió el cliente, o vacío." },
      jornada: { type: "string", enum: ["", "manana", "tarde"], description: "Solo si pidió la mañana o la tarde." },
      opcion: { type: "string", description: "Número de la opción si eligió por posición (la primera = 1), o vacío." },
      servicio: { type: "string", description: "Servicio que quiere, con el nombre exacto de la lista, o vacío." },
      nombre: { type: "string", description: "Nombre del cliente, o vacío." },
      correo: { type: "string", description: "Correo del cliente, o vacío." },
      datos: { type: "string", description: "Otros datos que dio para la cita, o vacío. Copia completos todos los que dio el cliente, incluidos los números (cédula, edad, etc.)" },
      mensaje: { type: "string", description: "El mensaje de WhatsApp para el cliente." },
    },
    required: ["analisis", "accion", "dia", "hora", "jornada", "opcion", "servicio", "nombre", "correo", "datos", "mensaje"],
  },
};

/** El formulario de este agente: sin el campo del correo si no se pide, para que la IA no lo invente. */
export function formatoDeCitas(c: Pick<ConfigDeAgenda, "pedirCorreo">) {
  if (c.pedirCorreo) return FORMATO_DE_CITAS;
  const properties = Object.fromEntries(Object.entries(FORMATO_DE_CITAS.esquema.properties).filter(([campo]) => campo !== "correo"));
  return { ...FORMATO_DE_CITAS, esquema: { ...FORMATO_DE_CITAS.esquema, properties, required: Object.keys(properties) } };
}

export type RespuestaDeIa = { texto: string; orden: OrdenDeCita | null; aPersona: boolean };

/** Lee el formulario de la IA. Si no es un JSON valido, se toma como un mensaje normal. */
export function leerOrden(respuesta: string): RespuestaDeIa {
  let crudo: Record<string, unknown>;
  try {
    crudo = JSON.parse(respuesta) as Record<string, unknown>;
    if (!crudo || typeof crudo !== "object") throw new Error();
  } catch {
    // Un JSON cortado a la mitad no se le puede mandar al cliente.
    return { texto: respuesta.trim().startsWith("{") ? "" : sinNotas(respuesta), orden: null, aPersona: false };
  }
  const campo = (k: string) => (typeof crudo[k] === "string" || typeof crudo[k] === "number" ? String(crudo[k]).trim() : "");
  const accion = campo("accion");
  const texto = sinNotas(campo("mensaje"));
  if (accion === "pasar_a_persona") return { texto, orden: null, aPersona: true };
  if (accion === "ninguna" || !(ACCIONES as readonly string[]).includes(accion)) return { texto, orden: null, aPersona: false };

  const dia = campo("dia");
  const hora = campo("hora").padStart(5, "0");
  const jornada = sinTildes(campo("jornada"));
  const opcion = Number(campo("opcion"));
  const correo = campo("correo").toLowerCase();
  return {
    texto,
    aPersona: false,
    orden: {
      accion: accion as OrdenDeCita["accion"],
      dia: /^\d{4}-\d{2}-\d{2}$/.test(dia) && bogotaAIso(`${dia}T00:00`) ? dia : null,
      hora: HORA.test(hora) ? hora : null,
      jornada: jornada === "manana" || jornada === "tarde" ? jornada : null,
      opcion: Number.isInteger(opcion) && opcion > 0 ? opcion : null,
      servicio: limpio(campo("servicio"), 60) || null,
      nombre: limpio(campo("nombre"), 80) || null,
      correo: correoValido(correo) ? correo : null,
      datos: limpio(campo("datos"), 500) || null,
    },
  };
}

/**
 * El mensaje que acompana la lista de horarios: sin las horas que la IA haya
 * puesto por su cuenta (renglones de lista) y vacio si aun asi ofrece alguna.
 */
export function textoConHorarios(texto: string): string {
  const sinLista = texto
    .split("\n")
    .filter((l) => !/^\s*([-•*]|\d+[.)])\s/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const a = afirmacionSinOrden(sinLista);
  return a === "confirma" || a === "ofrece" ? "" : sinLista;
}

/** Las notas del historial ("[Sistema: ...]") no son para el cliente, por si la IA las copia. */
const sinNotas = (t: string) => t.replace(/\[\s*Sistema\s*:[^\]]*\]/gi, "").replace(/\n{3,}/g, "\n\n").trim();

/** El inicio (ISO) que pide la orden: por fecha y hora, o por numero de opcion de la ultima oferta. */
export function inicioPedido(orden: OrdenDeCita, oferta: string[]): string | null {
  if (orden.dia && orden.hora) return bogotaAIso(`${orden.dia}T${orden.hora}`);
  if (orden.opcion) return oferta[orden.opcion - 1] ?? null;
  if (orden.hora) {
    // Solo dijo la hora: sirve si en la oferta hay una unica opcion a esa hora.
    const iguales = oferta.filter((h) => isoABogotaLocal(h).slice(11) === orden.hora);
    if (iguales.length === 1) return iguales[0];
    // O si todo lo ofrecido era del mismo dia ("¿el martes?" ... "a las 4").
    const dias = [...new Set(oferta.map(diaDe))];
    if (iguales.length === 0 && dias.length === 1) return bogotaAIso(`${dias[0]}T${orden.hora}`);
  }
  return null;
}

const ORDINALES: [RegExp, number][] = [
  [/primer[oa]?/, 1],
  [/segund[oa]/, 2],
  [/tercer[oa]?/, 3],
  [/cuart[oa]/, 4],
  [/quint[oa]/, 5],
  [/ultim[oa]/, -1],
];
const DICE_HORA = /\b(?:a|para|tipo|de)\s+las?\s+(?:\d|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)|\b\d{1,2}\s*(?::\d{2}|[ap]\.?\s?m\b)/;

/** "el segundo", "la opcion 3", "el ultimo": que posicion de la lista eligio, o null. */
export function posicionElegida(mensaje: string, total: number): number | null {
  const t = sinTildes(mensaje);
  if (t.length > 60 || DICE_HORA.test(t)) return null;
  const numero = /\b(?:opcion|numero)\s+(\d{1,2})\b/.exec(t);
  let n = numero ? Number(numero[1]) : null;
  if (n === null) {
    const dicho = ORDINALES.filter(([r]) =>
      new RegExp(`(?:^|\\b(?:el|la|al|opcion|ese|quiero|mejor)\\s+)(?:${r.source})(?!\\s+(?:vez|cita|consulta|apellido|nombre))\\b`).test(t)
    );
    if (dicho.length !== 1) return null;
    n = dicho[0][1] === -1 ? total : dicho[0][1];
  }
  return n >= 1 && n <= total ? n : null;
}

const MOSTRO_HORARIOS = "[Sistema: se le mostraron los horarios disponibles]";

/**
 * Corrige lo que la IA no puede saber. No ve los horarios ofrecidos, asi que con
 * "el segundo" a veces inventa una hora: la posicion la resuelve el servidor. Y
 * si quiere agendar sin que el cliente haya elegido horario, se le muestran.
 */
export function ajustarOrden(
  orden: OrdenDeCita | null,
  d: { historial: { role: string; content: string }[]; oferta: string[]; tieneCita: boolean }
): OrdenDeCita | null {
  // Sin cita no hay asistencia que confirmar: un "si, confirmo" es que quiere la hora que eligio.
  if (orden?.accion === "confirmar" && !d.tieneCita) orden = { ...orden, accion: "agendar" };
  if (!orden || (orden.accion !== "agendar" && orden.accion !== "cambiar")) return orden;
  let nueva = orden;
  const desde = d.historial.findLastIndex((t) => t.role === "assistant" && t.content.includes(MOSTRO_HORARIOS));
  if (desde >= 0 && d.oferta.length > 0) {
    const dichos = d.historial.slice(desde + 1).filter((t) => t.role === "user").map((t) => t.content);
    const posicion = dichos.map((t) => posicionElegida(t, d.oferta.length)).findLast((n) => n !== null);
    if (posicion && !dichos.some((t) => DICE_HORA.test(sinTildes(t)))) nueva = { ...nueva, opcion: posicion, dia: null, hora: null };
  }
  if (nueva.accion === "agendar" && !d.tieneCita && !inicioPedido(nueva, d.oferta)) nueva = { ...nueva, accion: "horarios" };
  return nueva;
}

const AFIRMA_CITA =
  /(?<!\p{L})(?:(?:qued(?:ó|aste|as|a|ará|arás)|est(?:á|ás)|ha sido|fue)\s+(?:ya\s+)?(?:agendad|confirmad|reservad|programad|apartad|cancelad|reprogramad)[oa]s?|(?:te|la|lo|he)\s+(?:agendé|reservé|programé|aparté|cancelé|reprogramé|agendado|reservado|cancelado)|cita\s+(?:agendada|confirmada|reservada|cancelada))(?!\p{L})/iu;
const OFRECE_HORA = /\b(tengo|tenemos|hay|disponibles?|libres?|opciones|horarios)\b[^\n]{0,80}?\b\d{1,2}(:\d{2})?\s*(a\.?\s?m|p\.?\s?m)\b/i;

// "Voy a verificar los horarios, un momento": promete algo que sin orden nunca pasa.
const PROMETE =
  /(?<!\p{L})(?:voy a|déjame|dejame|permíteme|procedo a|ya (?:te|mismo))\s+(?:\p{L}+\s+){0,2}?(?:verific|revis|consult|mostr|muestr|agend|reserv|program|cancel|confirm|busc)\p{L}*|(?<!\p{L})(?:dame )?un (?:momento|momentico|segundo)(?!\p{L})/iu;

/**
 * La IA dijo algo de citas que solo el servidor puede decir (una hora libre o
 * que ya quedo agendada) o prometio hacerlo, sin dar la orden. null si el texto esta bien.
 */
export function afirmacionSinOrden(texto: string): "confirma" | "ofrece" | "promete" | null {
  if (AFIRMA_CITA.test(texto)) return "confirma";
  if (OFRECE_HORA.test(texto)) return "ofrece";
  return PROMETE.test(texto) ? "promete" : null;
}

// ── Lo que sabe la IA ───────────────────────────────────────────────────────

const hora12 = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${hhmm.slice(3)} ${h < 12 ? "a. m." : "p. m."}`;
};

export function horarioEnTexto(c: ConfigDeAgenda): string {
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((d) => c.horario[d]?.length)
    .map((d) => `${DIAS[d]} ${c.horario[d].map((f) => `${hora12(f.desde)} a ${hora12(f.hasta)}`).join(" y ")}`)
    .join("; ");
}

/** La parte de las instrucciones que convierte al agente en uno que agenda. Sin nada del calendario. */
export function seccionDeCitas(c: ConfigDeAgenda, ahoraMs: number, tieneCita: boolean): string {
  const hoy = diaDe(new Date(ahoraMs).toISOString());
  const calendario = Array.from({ length: Math.min(c.diasAdelante, 21) + 1 }, (_, i) => {
    const dia = sumarDias(hoy, i);
    const [, mes, num] = dia.split("-").map(Number);
    return `${DIAS[diaDeLaSemana(dia)]} ${num} ${MESES_CORTOS[mes - 1]} = ${dia}${i === 0 ? " (hoy)" : i === 1 ? " (mañana)" : ""}`;
  }).join("\n");
  const varios = c.servicios.length > 1;
  const pedir = ["nombre completo", varios ? "servicio" : "", datosParaPedir(c.datos), c.pedirCorreo ? "correo (para la invitación)" : ""].filter(Boolean).join("; ");

  return `AGENDAR CITAS — ESTA ES TU ESPECIALIDAD Y TU META:
Lleva la conversación, de forma natural y sin presionar, a que el cliente quede con una cita. Resuelve primero su duda y en esa misma respuesta invítalo a agendar.
Los horarios y la reserva los maneja el sistema. Tú decides en cada respuesta una "accion" y el sistema la ejecuta al instante:
- "horarios": mostrarle los horarios libres. Úsala cuando quiera cita, pregunte disponibilidad o acepte agendar y todavía no haya elegido un horario. Si pidió un día llena "dia"; si pidió mañana o tarde llena "jornada".
- "agendar": reservar. Úsala apenas el cliente elija horario ("dia" y "hora", o "opcion" si lo eligió por posición). Para reservar se necesita: ${pedir}.
- "cambiar": mover su cita a otra hora. Si no ha dicho la nueva hora, deja "dia" y "hora" vacíos y el sistema le muestra opciones.
- "cancelar": cancelar su cita, solo si lo pide con claridad.
- "consultar": decirle cuándo es su cita.
${tieneCita ? '- "confirmar": anotar que SÍ asistirá a la cita que ya tiene. Úsala cuando responda que sí al recordatorio o diga que ahí estará. Si dice que no puede ir, pregúntale si prefiere cambiarla o cancelarla.\n' : ""}- "pasar_a_persona": solo si pide hablar con una persona, hace un reclamo serio o pregunta algo que no puedes resolver. Querer una cita NUNCA es motivo para esto.
- "ninguna": conversar, responder una duda, pedir un dato que falta, o contestar cuando agradece o se despide.

Pasos:
1. Si quiere cita y no ha elegido horario: "horarios". Si ya dijo un día y una hora exactos, eso es elegir horario: pasa al paso 2.
2. Si ya eligió horario y no sabes su nombre: "agendar" de una vez con lo que tengas; el sistema revisa que esté libre y le pide los datos. Si ya sabes su nombre y falta otro dato: "ninguna" y pídele en un solo mensaje lo que falte. No vuelvas a pedir lo que ya dijo en el chat ni pidas datos que no estén en esa lista.
3. Si ya tienes horario y datos: "agendar" de una vez, repitiendo el día y la hora que eligió aunque los haya dicho varios mensajes atrás.

Reglas del "mensaje":
- Con "horarios" escribe una frase corta (por ejemplo: "¡Claro! Mira los horarios y elige el que te quede mejor"); el sistema pone las horas debajo. Si además preguntó algo, respóndelo ahí mismo.
- NUNCA digas que vas a revisar, verificar o agendar ni pidas esperar un momento: elige la acción y el sistema lo hace ya.
- NUNCA escribas horas disponibles ni digas que algo está libre u ocupado: solo el sistema lo sabe.
- NUNCA digas que la cita quedó agendada, cambiada o cancelada: eso lo dice el sistema al ejecutar la acción.
- Los textos "[Sistema: ...]" del historial son notas internas: no los copies.

Servicios: ${c.servicios.map((s) => `${s.nombre} (${s.minutos} min)`).join(", ")}.
Horario general de atención: ${horarioEnTexto(c)}.${c.atiendeFestivos ? "" : " No se atiende en festivos."}
Modalidad: ${c.conMeet ? "reunión virtual por Google Meet (el enlace lo envía el sistema)" : c.lugar ? `presencial. ${c.lugar}` : "presencial"}.
Este cliente ${tieneCita ? "YA TIENE una cita agendada por ti: no uses las acciones horarios ni agendar salvo que pida claramente otra; ayúdale si quiere confirmarla, consultarla, cambiarla o cancelarla." : "todavía no tiene cita."}

Fechas (usa esta tabla, no las calcules):
${calendario}`;
}

/** Los mensajes de citas que salieron del CRM: al modelo no le llega su contenido. */
export const ORIGEN_AGENDA = "agenda";
const ES_RECORDATORIO = /^(⏰ )?Hola[^\n]{0,80}, te recordamos tu cita/;
const ES_OFERTA = /^(📅|Ese horario|Ese día|No tengo)/;

/**
 * Lo que ve la IA en lugar de un mensaje de cita, o null si el mensaje es normal.
 * Cubre los del agente (origen "agenda") y las confirmaciones que manda una
 * persona desde la Agenda (por su texto o porque llevan el enlace de Meet).
 */
export function notaParaLaIa(m: { direction?: string; origen?: string | null; body?: string | null }): string | null {
  if (m.direction === "in") return null;
  const cuerpo = m.body ?? "";
  if (ES_RECORDATORIO.test(cuerpo)) return "[Sistema: se le recordó su cita y se le preguntó si va a asistir]";
  if (m.origen === ORIGEN_AGENDA) {
    if (cuerpo.startsWith(PIDE_DATOS)) return "[Sistema: el horario que eligió está libre; se le pidieron sus datos para reservarlo]";
    return ES_OFERTA.test(cuerpo) ? MOSTRO_HORARIOS : "[Sistema: se le envió la información de su cita]";
  }
  if (/te confirm(o|amos) (nuestra|tu) cita|meet\.google\.com\/[a-z]{3}-/i.test(cuerpo)) return "[Sistema: se le envió la información de su cita]";
  return null;
}

// ── Textos para el cliente ──────────────────────────────────────────────────

const horaDe = (iso: string) => hora12(isoABogotaLocal(iso).slice(11));
function diaLegible(dia: string): string {
  const [, mes, num] = dia.split("-").map(Number);
  return `${DIAS[diaDeLaSemana(dia)]} ${num} ${MESES_CORTOS[mes - 1]}`;
}

/** Fila de la lista de WhatsApp (maximo 24 caracteres): "Vie 19 dic 3:00 p. m." */
export function tituloDeFila(iso: string): string {
  const dia = diaDe(iso);
  const [, mes, num] = dia.split("-").map(Number);
  return `${DIAS_CORTOS[diaDeLaSemana(dia)]} ${num} ${MESES_CORTOS[mes - 1]} ${horaDe(iso)}`;
}

export function textoDeOferta(opciones: string[], aviso?: string | null): string {
  const dias = [...new Set(opciones.map(diaDe))];
  const lineas = dias.map((d) => `*${diaLegible(d).replace(/^./, (l) => l.toUpperCase())}:* ${opciones.filter((h) => diaDe(h) === d).map(horaDe).join(" · ")}`);
  return [aviso || "📅 Estos son los horarios disponibles:", "", ...lineas, "", "¿Cuál te queda mejor?"].join("\n");
}

const PREFIJO_FILA = "cita:";
/** Con `citaId`, la fila mueve esa cita (viene del boton "Cambiar la cita" del recordatorio). */
export const idDeFila = (iso: string, citaId?: string) => `${PREFIJO_FILA}${iso}${citaId ? `|${citaId}` : ""}`;
export function leerFila(id: string | null | undefined): { inicio: string; citaId: string | null } | null {
  if (!id?.startsWith(PREFIJO_FILA)) return null;
  const [inicio, citaId] = id.slice(PREFIJO_FILA.length).split("|");
  return Number.isNaN(Date.parse(inicio)) ? null : { inicio, citaId: citaId || null };
}
/** El cliente toco un horario de la lista: lo que queda escrito en el chat. null si no es una fila de citas. */
export function textoDeFilaElegida(id: string | null | undefined): string | null {
  const fila = leerFila(id);
  return fila && `Elijo el ${textoDeFecha(fila.inicio)}`;
}

const PIDE_DATOS = "¡Ese horario está libre! ";
/**
 * Los datos extra como se le dicen al cliente. El dueno suele escribirlos como
 * una orden ("Pregunta cedula, nombre y motivo") y el nombre ya se pide siempre.
 */
export function datosParaPedir(datos: string): string {
  return datos
    .trim()
    .replace(/^(?:(?:pregunta|pide|p[ií]de|solicita|pregunte|pida|solicite|preguntar|pedir|solicitar)(?:le|les)?)\s*:?\s+(?:(?:por|el|la|los|las|su|sus)\s+)*/i, "")
    .split(/\s*,\s*|\s+y\s+(?=(?:el |la |su )?(?:nombre|c[eé]dula|motivo|correo|edad|tel[eé]fono)\b)/i)
    .map((d) => d.trim().replace(/[.;]+$/, ""))
    .filter((d) => d && !/^(?:el |su )?nombre(?:s)?(?: completo| y apellidos?)?$/i.test(d))
    .join(", ");
}

/** Eligio un horario libre, pero aun no ha dicho su nombre. */
export function textoParaPedirDatos(c: ConfigDeAgenda): string {
  const extras = [datosParaPedir(c.datos), c.pedirCorreo ? "tu correo" : ""].filter(Boolean).join(" y ");
  return `${PIDE_DATOS}Para dejártelo reservado, escríbeme tu nombre completo${extras ? ` y estos datos: ${extras}` : ""}. 😊`;
}

export function textoDeConfirmacionIa(d: {
  nombre: string | null;
  servicio: string;
  inicioIso: string;
  lugar: string;
  meetUrl: string | null;
  cambio?: boolean;
}): string {
  const saludo = d.nombre ? `¡Listo, ${d.nombre.split(" ")[0]}! ` : "¡Listo! ";
  return [
    `✅ ${saludo}${d.cambio ? "Tu cita quedó para la nueva hora" : "Tu cita quedó agendada"}:`,
    "",
    `*${d.servicio}*`,
    `🗓️ ${textoDeFecha(d.inicioIso)} (hora de Colombia)`,
    d.meetUrl ? `💻 Reunión por Meet: ${d.meetUrl}` : d.lugar ? `📍 ${d.lugar}` : null,
    "",
    "Si necesitas cambiarla o cancelarla, escríbeme por aquí.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}
