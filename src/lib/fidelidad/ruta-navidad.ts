import { ETAPAS, diasDespuesDe, type Boton, type Etapa } from "@/lib/fidelidad/etapas";

/**
 * Ruta de las cuentas del regalo de Navidad (promocion "navidad", 0200).
 *
 * Va aparte del plan general: se enciende con `config.navidad` aunque el plan
 * general este apagado, y termina sola el dia que vence el mes de regalo. Quien
 * compra un plan cambia de plan y sale de la ruta. Los dias se cuentan desde el registro.
 *
 * Todo lo de aqui es puro; el envio esta en `envio.ts`.
 */
export const CODIGO_NAVIDAD = "navidad";

/** "Bienvenida y Reconocimiento de la Plataforma", en Capacitaciones. */
export const VIDEO_PRIMEROS_PASOS = "95349ed3-6026-48d4-b758-03b1025fa30e";

/** Con menos chats que estos no se manda el resultado: seria un numero que desanima. */
export const MINIMO_DE_CHATS_PARA_RESULTADO = 3;

const DASHBOARD = "https://crmbybluee.blue/dashboard";
const btnVideo: Boton = { type: "URL", text: "Ver el video", url: DASHBOARD };
const btnEntrar: Boton = { type: "URL", text: "Entrar a mi CRM", url: DASHBOARD };

/** Una etapa del plan general, en otro dia de esta ruta. */
function delPlan(clave: string, cambios: Partial<Etapa> = {}): Etapa {
  const e = ETAPAS.find((x) => x.clave === clave);
  if (!e) throw new Error(`La ruta de Navidad usa una etapa que no existe: ${clave}`);
  return { ...e, ...cambios };
}

const ruta = delPlan("onb_ruta");
const agente = delPlan("onb_agente_ia");

export const RUTA_NAVIDAD: Etapa[] = [
  {
    clave: "nav_inicio",
    plantilla: "navidad_primeros_pasos",
    titulo: "Navidad · video de primeros pasos y conexión en 15 minutos",
    dia: 2,
    ancla: "inicio",
    aplica: "normal",
    prio: 2,
    categoria: "MARKETING",
    videos: ["Bienvenida y Reconocimiento de la Plataforma"],
    ejemplos: ["Carlos (Tienda Angelita)"],
    cuerpo: `Hola {{1}} 🎄 Soy Juanes, de Bybluee. Tu mes PRO de regalo ya está activo.

Mira este video de 4 minutos y, si quieres, conectamos tu WhatsApp juntos en 15 minutos, gratis.

¿Te queda mejor en la mañana o en la tarde?`,
    botones: [btnVideo, { type: "QUICK_REPLY", text: "En la mañana" }, { type: "QUICK_REPLY", text: "En la tarde" }],
    // Mientras Meta no apruebe la nueva sale la ruta de arranque, que ya esta aprobada.
    respaldo: { plantilla: ruta.plantilla, cuerpo: ruta.cuerpo, botones: ruta.botones },
  },
  delPlan("conectar_2_dias", { dia: 4, titulo: "Navidad · recordatorio para conectar" }),
  delPlan("conectar_7_dias", { titulo: "Navidad · 7 días sin conectar: lo hacemos contigo" }),
  {
    clave: "nav_automatiza",
    plantilla: "navidad_automatiza",
    titulo: "Navidad · agente de IA o automatizaciones",
    dia: 9,
    ancla: "inicio",
    aplica: "normal",
    prio: 3,
    categoria: "MARKETING",
    soloConLinea: true,
    videos: ["Agente de IA - API KEY de AI"],
    ejemplos: ["Carlos (Tienda Angelita)"],
    cuerpo: `Hola {{1}} 👋 Tu WhatsApp ya está conectado. Ahora puedes dejar que tu CRM responda por ti cuando estás ocupado.

Elige lo que más te sirva:

🤖 Agente de IA: conversa con tus clientes y resuelve sus dudas
⚡ Automatizaciones: envían la respuesta que tú escribes, sin IA

Es opcional y puedes usar una o las dos. ¿Con cuál quieres que te ayudemos a empezar?`,
    botones: [{ type: "QUICK_REPLY", text: "Agente de IA" }, { type: "QUICK_REPLY", text: "Automatizaciones" }, btnEntrar],
    respaldo: { plantilla: agente.plantilla, cuerpo: agente.cuerpo, botones: agente.botones },
  },
  delPlan("onb_vender", { dia: 14, ancla: "inicio", titulo: "Navidad · importa tu base y lanza tu primera campaña" }),
  delPlan("onb_como_vas", { dia: 18, ancla: "inicio", titulo: "Navidad · ¿cómo vas?" }),
  {
    clave: "nav_resultado",
    plantilla: "navidad_tu_resultado",
    titulo: "Navidad · tu resultado del mes",
    dia: 21,
    ancla: "inicio",
    aplica: "normal",
    prio: 3,
    categoria: "MARKETING",
    soloConLinea: true,
    nueva: true,
    ejemplos: ["Carlos (Tienda Angelita)", "48", "132", "23 de enero de 2027"],
    cuerpo: `Hola {{1}} 👋 Mira lo que lograste con tu mes de regalo en Bybluee:

💬 {{2}} personas te escribieron
✅ {{3}} respuestas salieron desde tu CRM

Tu mes termina el {{4}}. Elige tu plan y sigue atendiendo a tus clientes sin perder nada de lo que ya tienes.`,
    botones: [{ type: "URL", text: "Elegir mi plan", url: `${DASHBOARD}/billing` }],
  },
  delPlan("vence_7_dias"),
  delPlan("vence_2_dias"),
  delPlan("vence_hoy"),
];

/** Etapas que solo existen en esta ruta (las demas son del plan general). */
export function etapaDeNavidad(clave: string): Etapa | undefined {
  return RUTA_NAVIDAD.find((e) => e.clave === clave);
}

export type CuentaDeNavidad = {
  estado: string;
  accesoDesactivado: boolean;
  /** Fecha (Bogota) en que se registro. */
  inicio: string | null;
  /** Fecha (Bogota) en que termina el mes de regalo. */
  vencimiento: string | null;
  tieneLinea: boolean;
  /** Chats con mensajes del cliente desde el registro. */
  chats?: number;
};

/** ¿Sigue en su mes de regalo? El dia del vencimiento todavia cuenta. */
export function enMesDeRegalo(c: Pick<CuentaDeNavidad, "estado" | "accesoDesactivado" | "vencimiento">, hoy: string): boolean {
  if (c.accesoDesactivado || !c.vencimiento) return false;
  const dia = diasDespuesDe(c.vencimiento, hoy);
  return dia < 0 ? c.estado === "active" : dia === 0 && (c.estado === "active" || c.estado === "past_due");
}

/** Lo que le toca HOY a una cuenta de Navidad. Pasado el vencimiento, nada. */
export function etapasDeNavidad(c: CuentaDeNavidad, hoy: string): Etapa[] {
  if (!enMesDeRegalo(c, hoy)) return [];
  return RUTA_NAVIDAD.filter((e) => {
    const desde = e.ancla === "vencimiento" ? c.vencimiento : c.inicio;
    if (!desde || diasDespuesDe(desde, hoy) !== e.dia) return false;
    if (e.soloSinLinea && c.tieneLinea) return false;
    if (e.soloConLinea && !c.tieneLinea) return false;
    if (e.clave === "nav_resultado" && (c.chats ?? 0) < MINIMO_DE_CHATS_PARA_RESULTADO) return false;
    return true;
  });
}
