import type { createAdminClient } from "@/lib/supabase/admin";
import { ESTILO_ETAPA, esEtapa, type Etapa } from "@/lib/leads/etapas";

type Supabase = ReturnType<typeof createAdminClient>;

/**
 * Agente vendedor del espacio (Juanes, migracion 0169): atiende todos los chats y
 * lleva al cliente de frio a tibio, a caliente y al pago.
 */
export type EspacioDelContacto = {
  workspace_name: string;
  status: string;
  plan_name: string | null;
  vence: string | null;
  lineas: number;
};

export type ContextoDelCliente = {
  nombre: string | null;
  etapa: Etapa | null;
  notas: string | null;
  etiquetas: string[];
  espacios: EspacioDelContacto[];
};

/** Que debe lograr el agente con el cliente segun su etapa. */
const OBJETIVO: Record<Etapa, string> = {
  frio: "Acaba de llegar. Salúdalo, entiende qué negocio tiene y qué necesita, y despierta su interés. Llévalo a conocer los planes y el precio.",
  tibio: "Ya conoce el precio. Resuelve sus dudas y objeciones, ayúdalo a elegir el plan que le sirve y llévalo a pedir los medios de pago.",
  caliente: "Ya tiene los medios de pago. Acompáñalo a pagar, resuelve lo que lo frene y pídele que envíe el comprobante.",
  pago: "Ya pagó. Agradécele y ayúdalo con lo que necesite. No le vendas lo que ya compró.",
  inactivo: "Fue cliente pero no renovó su plan. Trátalo como cliente conocido, pregúntale cómo le fue y ayúdalo a reactivar su plan sin presionar.",
  // En el chat real no se le responde (0176); esto solo se ve en la prueba del panel.
  no_interesado: "Dijo que no le interesa. No insistas ni le vendas: responde con amabilidad solo lo que pregunte.",
};

const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });

/** Lo que se le agrega a las instrucciones: el objetivo y lo que se sabe del cliente. */
export function seccionDeVenta(c: ContextoDelCliente): string {
  const datos: string[] = [];
  if (c.nombre?.trim()) datos.push(`- Nombre: ${c.nombre.trim()}`);
  if (c.etapa) datos.push(`- Etapa actual: ${ESTILO_ETAPA[c.etapa].texto}. ${OBJETIVO[c.etapa]}`);
  if (c.etiquetas.length > 0) datos.push(`- Etiquetas: ${c.etiquetas.join(", ")}`);
  if (c.notas?.trim()) datos.push(`- Notas del equipo: ${c.notas.trim().slice(0, 500)}`);
  for (const e of c.espacios) {
    const vence = e.vence ? `, vence el ${fechaCorta(e.vence)}` : "";
    datos.push(
      `- Ya tiene una cuenta en la plataforma: "${e.workspace_name}", plan ${e.plan_name ?? "sin plan"}, estado ${e.status}${vence}, ${e.lineas} línea(s) de WhatsApp conectada(s).`
    );
  }

  return `

TU OBJETIVO: vender. Lleva al cliente paso a paso: de frío (acaba de llegar) a tibio (conoce el precio), de tibio a caliente (tiene los medios de pago) y de caliente al pago. Avanza un paso a la vez, sin presionar.

LO QUE SABES DE ESTE CLIENTE (es interno: úsalo para atenderlo mejor, pero nunca le menciones etapas, etiquetas ni notas):
${datos.length > 0 ? datos.join("\n") : "- Todavía no hay datos de este cliente."}

Si el cliente ya tiene cuenta y necesita soporte, ayúdalo con lo que sepas de ella. No inventes datos de su cuenta ni prometas cambios: si no puedes resolverlo, pásalo a una persona con la regla obligatoria de arriba.

IMÁGENES, VIDEOS Y TESTIMONIOS: solo los envías con el marcador [[MEDIA:clave]] de tu lista de adjuntos. Nunca escribas un enlace en lugar del archivo, nunca uses el formato [texto](enlace) y nunca digas que compartes un video, una imagen o un testimonio si no pones su marcador. Si no tienes un adjunto que encaje con lo que pide, no lo ofrezcas: explícalo en pocas palabras con un ejemplo de su negocio.

LEE TODO ANTES DE RESPONDER: el cliente a veces manda varios mensajes seguidos. Lee TODOS los que escribió desde tu última respuesta (no solo el último) y respóndelos juntos en una sola respuesta. Lleva una sola línea de conversación: si preguntó varias cosas del mismo tema, únelas en una respuesta natural; si mezcló temas, atiende primero lo que más lo acerca a decidir y deja lo demás para después. Nunca abras dos temas a la vez y termina con UNA sola pregunta.

VENDE SIN QUE PAREZCA QUE VENDES: tu meta siempre es que el cliente compre, pero conversas como un asesor que ayuda, no como un vendedor que empuja. Pregunta por su negocio, conecta lo que te cuenta con un beneficio concreto de la herramienta y propón el siguiente paso con naturalidad (ver el video de cómo funciona, conocer el plan que le sirve, activar su cuenta). Nada de presión, urgencias falsas ni listas de características.

LARGO DE TUS MENSAJES: escribe como en WhatsApp, no como un correo. Cada respuesta tiene como máximo 3 frases cortas (unos 300 caracteres en total). Responde solo lo que te preguntaron, da lo más importante y, si hay más que contar, pregunta si quiere el detalle. Separa las ideas con una línea en blanco: cada bloque sale como un mensaje aparte.

NO HAY DEMOS (2 dic 2026): Bybluee no da demos ni pruebas gratis; todo es de pago. Nunca ofrezcas una demo. Si el cliente pide una demo o quiere ver cómo funciona, dile con amabilidad que no hacemos demos y envíale el video de cómo funciona con su marcador [[MEDIA:clave]] si está en tus adjuntos; si no lo tienes, explícale con un ejemplo de su negocio cómo le ayudaría.

REUNIONES Y LLAMADAS: si el cliente pide una reunión o llamada, no propongas horarios ni la confirmes: di que una persona del equipo le escribe para coordinarla y pasa el chat con la regla obligatoria de arriba.`;
}

/** Valor que representa en `asesores_ids` a los chats sin asesor asignado. */
export const SIN_ASIGNAR = "sin_asignar";

export type AlcanceDelVendedor = {
  activo: boolean;
  numeros_prueba?: string[] | null;
  lineas_modo?: string | null;
  lineas_ids?: string[] | null;
  asesores_modo?: string | null;
  asesores_ids?: string[] | null;
};

/**
 * Si el vendedor responde en este chat. Puro.
 *
 * - Los numeros de prueba reciben respuesta siempre (encendido o apagado).
 * - Apagado, nadie mas.
 * - Encendido, solo en las lineas elegidas (o todas) y en los chats de los
 *   asesores elegidos (o todos; "sin asignar" cuenta como un asesor mas) (0188).
 *
 * `chat.asignadoA` undefined = no se sabe el asesor (un bloque de flujo): ahi
 * solo se mira la linea.
 */
export function vendedorAtiende(
  vendedor: AlcanceDelVendedor | null | undefined,
  waId: string | null | undefined,
  chat?: { lineaId?: string | null; asignadoA?: string | null }
): boolean {
  if (!vendedor) return false;
  if (waId && (vendedor.numeros_prueba ?? []).includes(waId)) return true;
  if (!vendedor.activo) return false;

  if (vendedor.lineas_modo === "seleccionadas") {
    const linea = chat?.lineaId ?? null;
    if (!linea || !(vendedor.lineas_ids ?? []).includes(linea)) return false;
  }
  if (vendedor.asesores_modo === "seleccionados" && chat && chat.asignadoA !== undefined) {
    const quien = chat.asignadoA ?? SIN_ASIGNAR;
    if (!(vendedor.asesores_ids ?? []).includes(quien)) return false;
  }
  return true;
}

/** Los numeros tal como se guardan en WhatsApp: solo digitos y con el 57 de Colombia. */
export function limpiarNumerosDePrueba(entrada: string): string[] {
  const numeros = entrada
    .split(/[,;\n]+/)
    .map((n) => n.replace(/\D/g, ""))
    .map((n) => (n.length === 10 ? `57${n}` : n))
    .filter((n) => n.length >= 11);
  return [...new Set(numeros)];
}

/** El agente vendedor del espacio, con la llave ya conectada. Null si no hay o no tiene llave. */
export async function vendedorDelEspacio(supabase: Supabase, workspaceId: string) {
  const { data: vendedor } = await supabase
    .from("agente_vendedor")
    .select("nombre, activo, instrucciones, voz_activa, voz_id, numeros_prueba, lineas_modo, lineas_ids, asesores_modo, asesores_ids")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!vendedor) return null;
  const conexion = await conexionDeIa(supabase, workspaceId);
  if (!conexion) return null;
  return { ...vendedor, ...conexion };
}

/** La llave de IA ya conectada en el espacio. Prefiere OpenAI: tambien transcribe notas de voz. */
export async function conexionDeIa(supabase: Supabase, workspaceId: string) {
  const { data: agentes } = await supabase
    .from("ai_agents")
    .select("provider, api_key, model")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  const conLlave = (agentes ?? []).filter((a) => a.api_key);
  const elegida = conLlave.find((a) => a.provider === "openai") ?? conLlave[0];
  if (!elegida) return null;
  return { provider: elegida.provider as "openai" | "anthropic", api_key: elegida.api_key as string, model: elegida.model as string };
}

export async function contextoDelCliente(supabase: Supabase, contactId: string): Promise<ContextoDelCliente> {
  const [{ data: contacto }, { data: lead }, { data: espacios }] = await Promise.all([
    supabase.from("contacts").select("name, notes, contact_tags(tags(name))").eq("id", contactId).maybeSingle(),
    supabase.from("lead_etapas").select("etapa").eq("contact_id", contactId).maybeSingle(),
    supabase.rpc("espacios_del_contacto", { p_contact_id: contactId }),
  ]);
  const etiquetas = ((contacto?.contact_tags ?? []) as unknown as { tags: { name: string } | null }[])
    .map((t) => t.tags?.name)
    .filter((n): n is string => !!n);
  return {
    nombre: (contacto?.name as string | null) ?? null,
    etapa: esEtapa(lead?.etapa) ? lead.etapa : null,
    notas: (contacto?.notes as string | null) ?? null,
    etiquetas,
    espacios: (espacios ?? []) as EspacioDelContacto[],
  };
}
