/**
 * Onboarding de postventa: la serie de mensajes que recibe un cliente de Bybluee
 * cuando su lead pasa a la etapa "Pagó" (Admin > Leads).
 *
 * Objetivo doble: que el cliente arranque solo con los videos gratis de
 * Capacitaciones y, en el momento justo de cada paso, ofrecerle lo que se paga
 * aparte (ingeniero por horas, usuarios y números adicionales, pauta, portafolio).
 *
 * Reglas del diseño (fase 1: se ve en el Admin; el envío es la fase 2):
 * - Arranca con `lead_etapas.pago_el`. Solo cuentan los que llegan a Pagó DESPUÉS
 *   de encender el onboarding: no se le escribe de golpe a los clientes viejos.
 * - Se detiene si el lead sale de Pagó (No interesado, Inactivo).
 * - Un mensaje por día y nunca el mismo día que un mensaje del Plan de fidelidad.
 * - Entre 9:00 y 18:00 de Bogotá. Sin precios en el texto: los precios están en
 *   Servicios de Pago, dentro de Capacitaciones.
 */

export type BotonOnboarding = { tipo: "enlace" | "respuesta"; texto: string; url?: string };

export type Condicion = "siempre" | "sin_linea_conectada";

export type PasoOnboarding = {
  clave: string;
  /** Día después de llegar a Pagó en que sale. */
  dia: number;
  titulo: string;
  objetivo: string;
  /** Lo que se le enseña gratis. */
  videos: string[];
  /** Lo que se le ofrece de pago (nombres de Servicios de Pago). */
  ofrece: string[];
  condicion: Condicion;
  plantilla: string;
  categoria: "UTILITY" | "MARKETING";
  /** {{1}} = nombre del cliente. */
  cuerpo: string;
  botones: BotonOnboarding[];
};

export const URL_CAPACITACIONES = "https://crmbybluee.blue/dashboard/tutoriales";

const verCapacitaciones: BotonOnboarding = { tipo: "enlace", texto: "Ver mis capacitaciones", url: URL_CAPACITACIONES };
const verServicios: BotonOnboarding = { tipo: "enlace", texto: "Ver Servicios de Pago", url: URL_CAPACITACIONES };
export const RESPUESTA_INGENIERO = "Quiero un ingeniero";
const quieroIngeniero: BotonOnboarding = { tipo: "respuesta", texto: RESPUESTA_INGENIERO };

export const PASOS_ONBOARDING: PasoOnboarding[] = [
  {
    clave: "ruta",
    dia: 0,
    titulo: "Tu ruta de arranque",
    objetivo: "Dar la bienvenida y mandarlo a Capacitaciones con una ruta de 3 pasos.",
    videos: ["Bienvenida y Reconocimiento de la Plataforma", "Guía Para Tus primeras semanas"],
    ofrece: [],
    condicion: "siempre",
    plantilla: "onb_1_ruta_arranque",
    categoria: "UTILITY",
    cuerpo: `¡{{1}}, bienvenido a Bybluee! 🚀

Para que tu CRM quede trabajando esta misma semana, sigue esta ruta:

1️⃣ Mira el video de bienvenida (4 min)
2️⃣ Conecta tu WhatsApp a la API oficial
3️⃣ Configura tu agente de IA

Todo está en Capacitaciones, gratis y paso a paso. Te voy a acompañar por aquí en cada paso. 🙌`,
    botones: [verCapacitaciones],
  },
  {
    clave: "conectar",
    dia: 1,
    titulo: "Conecta tu WhatsApp",
    objetivo: "Que conecte su número. Si se le complica, ofrecer al ingeniero.",
    videos: ["Conecta Tu WhatsApp Con La API Oficial."],
    ofrece: ["Ingeniero especializado por Horas"],
    condicion: "sin_linea_conectada",
    plantilla: "onb_2_conectar",
    categoria: "UTILITY",
    cuerpo: `{{1}}, hoy va el paso más importante: conectar tu número a la API oficial de Meta. Sin eso tu CRM no recibe ni responde mensajes.

🎥 Te toma 2 minutos con el video "Conecta tu WhatsApp con la API oficial".

¿Prefieres que lo hagamos contigo? Un ingeniero te lo deja conectado en una videollamada.`,
    botones: [verCapacitaciones, quieroIngeniero],
  },
  {
    clave: "agente_ia",
    dia: 3,
    titulo: "Tu agente de IA",
    objetivo: "Que active el agente de IA y sus plantillas, o que compre la configuración.",
    videos: ["Agente de IA - API KEY de AI", "Plantillas: Como crearlas"],
    ofrece: ["Ingeniero especializado por Horas"],
    condicion: "siempre",
    plantilla: "onb_3_agente_ia",
    categoria: "MARKETING",
    cuerpo: `{{1}}, ¿ya tienes a tu agente de IA respondiendo por ti? 🤖

Es lo que atiende a tus clientes 24/7 mientras tú vendes. En Capacitaciones tienes el paso a paso para configurarlo y crear tus plantillas.

¿No tienes tiempo? Nuestro ingeniero te lo deja configurado con la información de tu negocio.`,
    botones: [verCapacitaciones, quieroIngeniero],
  },
  {
    clave: "equipo",
    dia: 7,
    titulo: "Suma a tu equipo",
    objetivo: "Primera semana: que invite asesores. Ofrecer usuarios y números adicionales.",
    videos: ["Invita A Tu Equipo Y Asigna Chats", "La Bandeja A Fondo"],
    ofrece: ["Compras mas Usuarios/Agentes para tu sistema", "Te hace falta mas Números APIs? Contrata adicionales"],
    condicion: "siempre",
    plantilla: "onb_4_equipo",
    categoria: "MARKETING",
    cuerpo: `¡Primera semana cumplida, {{1}}! ✅

Ahora suma a tu equipo: invita a tus asesores y reparte los chats para que nadie se quede sin respuesta (video de 3 min).

¿Te quedan cortos los usuarios o necesitas otro número de WhatsApp? Agrégalos desde Servicios de Pago, sin cambiar de plan.`,
    botones: [verServicios],
  },
  {
    clave: "vender",
    dia: 14,
    titulo: "Vende más",
    objetivo: "Campañas a su base y, para traer clientes nuevos, pauta y portafolio verificado.",
    videos: ["Importa Tu Base de Datos Desde Excel", "Tu Primera Campaña Masiva"],
    ofrece: ["Crea Pautas Campañas Publicitarias en Facebook e Instagram", "Verifica tu Portafolio Comercial"],
    condicion: "siempre",
    plantilla: "onb_5_vender",
    categoria: "MARKETING",
    cuerpo: `{{1}}, tu CRM ya está listo para vender. 💰

1️⃣ Importa tu base de clientes desde Excel
2️⃣ Lanza tu primera campaña masiva

¿Quieres que te lleguen clientes nuevos? Te creamos la pauta en Facebook e Instagram conectada directo a tu WhatsApp.`,
    botones: [verCapacitaciones, { tipo: "respuesta", texto: "Quiero pauta" }],
  },
  {
    clave: "como_vas",
    dia: 21,
    titulo: "¿Cómo vas?",
    objetivo: "Medir cómo va. Quien pide ayuda pasa a un asesor humano.",
    videos: [],
    ofrece: ["Ingeniero especializado por Horas"],
    condicion: "siempre",
    plantilla: "onb_6_como_vas",
    categoria: "MARKETING",
    cuerpo: `{{1}}, ya llevas 3 semanas con Bybluee. 🙌

Cuéntanos con un toque: ¿cómo te va con tu CRM?`,
    botones: [
      { tipo: "respuesta", texto: "Todo va bien" },
      { tipo: "respuesta", texto: "Necesito ayuda" },
      quieroIngeniero,
    ],
  },
];

export const DURACION_ONBOARDING_DIAS = PASOS_ONBOARDING[PASOS_ONBOARDING.length - 1].dia;

/** Días completos (calendario de Bogotá) desde que llegó a Pagó. */
export function diasEnOnboarding(pagoEl: Date, ahora: Date): number {
  const dia = (d: Date) => {
    const [a, m, dd] = d.toLocaleDateString("en-CA", { timeZone: "America/Bogota" }).split("-").map(Number);
    return Date.UTC(a, m - 1, dd) / 86_400_000;
  };
  return Math.round(dia(ahora) - dia(pagoEl));
}

export type EstadoOnboarding = {
  dias: number;
  /** Pasos que ya debieron salir (o se saltan por su condición). */
  hechos: number;
  /** El siguiente paso y en cuántos días le toca; null = terminó. */
  siguiente: { paso: PasoOnboarding; enDias: number } | null;
};

/** En qué punto de la serie va un cliente. `tieneLinea` decide el paso de conexión. */
export function estadoOnboarding(pagoEl: Date, ahora: Date, tieneLinea: boolean): EstadoOnboarding {
  const dias = diasEnOnboarding(pagoEl, ahora);
  const aplican = PASOS_ONBOARDING.filter((p) => !(p.condicion === "sin_linea_conectada" && tieneLinea));
  const hechos = aplican.filter((p) => p.dia < dias).length;
  const pendiente = aplican.find((p) => p.dia >= dias);
  return {
    dias,
    hechos,
    siguiente: pendiente ? { paso: pendiente, enDias: pendiente.dia - dias } : null,
  };
}

/** El texto como lo vería el cliente. */
export function cuerpoConNombre(paso: PasoOnboarding, nombre: string): string {
  return paso.cuerpo.replaceAll("{{1}}", nombre);
}
