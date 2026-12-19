import { cuantasVariables } from "@/lib/contactos/variables";
import { traducirErrorMeta } from "@/lib/whatsapp/errores";
import { nombreDeArchivoDeUrl } from "@/lib/whatsapp/nombre-archivo";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

// Destinatario segun el tipo de identificador (BSUID, migracion 0025):
// un numero va en "to"; un usuario con numero oculto (CO.xxxx) debe ir
// en "recipient" con recipient_type individual. Mandar el BSUID en "to"
// hacia que Meta aceptara el envio y luego lo marcara 131026 (no
// entregable).
function esBsuid(id: string): boolean {
  return /^[A-Z]{2}.[A-Za-z0-9]+$/.test(id);
}
function destinatario(to: string): Record<string, string> {
  return esBsuid(to) ? { recipient_type: "individual", recipient: to } : { to };
}

/**
 * Error de Meta ya traducido, pero sin perder el codigo.
 *
 * El mensaje traducido sirve para mostrarlo; el codigo sirve para actuar
 * (marcar al contacto que pidio no recibir marketing, por ejemplo). Antes se
 * lanzaba un Error pelado y quien lo atrapaba solo tenia el texto.
 */
export class ErrorDeMeta extends Error {
  readonly codigo: number | null;
  readonly subcodigo: number | null;

  constructor(mensaje: string, codigo: number | null, subcodigo: number | null) {
    super(mensaje);
    this.name = "ErrorDeMeta";
    this.codigo = codigo;
    this.subcodigo = subcodigo;
  }
}

async function graphFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${GRAPH_BASE}${path}`, init);
  const data = await res.json();
  if (!res.ok) {
    // Meta responde en ingles y con enlaces kilometricos; traducirErrorMeta
    // deja una frase accionable en español. El error crudo queda en el log.
    const err = data?.error;
    console.error("Meta Graph API error:", JSON.stringify(err ?? data));
    throw new ErrorDeMeta(
      traducirErrorMeta(err),
      typeof err?.code === "number" ? err.code : null,
      typeof err?.error_subcode === "number" ? err.error_subcode : null
    );
  }
  return data;
}

export async function exchangeCodeForToken(code: string): Promise<string> {
  const params = new URLSearchParams({
    client_id: process.env.NEXT_PUBLIC_META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    code,
  });
  const data = await graphFetch(`/oauth/access_token?${params.toString()}`);
  return data.access_token as string;
}

export async function subscribeAppToWaba(wabaId: string, accessToken: string) {
  return graphFetch(`/${wabaId}/subscribed_apps`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

// Embedded Signup's own OTP check (code_verification_status: VERIFIED)
// confirms the business owns the number, but that's a separate thing from
// actually *registering* it on the Cloud API — skip this and every send
// fails with "Registra este número de teléfono con la API de registro..."
// even though the number looks fully connected everywhere else. A fixed PIN
// is fine here: nothing in this app's flow ever re-registers the number
// interactively, so there's no real 2FA challenge to remember it for.
export async function registerPhoneNumber(phoneNumberId: string, accessToken: string) {
  return graphFetch(`/${phoneNumberId}/register`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messaging_product: "whatsapp", pin: "246813" }),
  });
}

export type NumeroDeLaCuenta = {
  id: string;
  display_phone_number?: string;
  is_on_biz_app?: boolean;
  platform_type?: string;
};

/** Numeros de una cuenta de WhatsApp Business (WABA), con la marca de uso doble. */
export async function listWabaPhoneNumbers(wabaId: string, accessToken: string): Promise<NumeroDeLaCuenta[]> {
  const data = await graphFetch(`/${wabaId}/phone_numbers?fields=id,display_phone_number,is_on_biz_app,platform_type`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return (data.data ?? []) as NumeroDeLaCuenta[];
}

/** Si el numero sigue vivo en la app WhatsApp Business ademas de la API (coexistencia). */
export async function getPhoneNumberCoexistence(phoneNumberId: string, accessToken: string): Promise<NumeroDeLaCuenta> {
  return graphFetch(`/${phoneNumberId}?fields=id,display_phone_number,is_on_biz_app,platform_type`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/**
 * Pide a Meta la sincronizacion inicial de un numero en coexistencia:
 * "smb_app_state_sync" (contactos) o "history" (historial de chats). Meta solo
 * deja pedir cada una UNA vez, dentro de las 24 horas siguientes a la conexion.
 */
export async function requestSmbAppDataSync(
  phoneNumberId: string,
  accessToken: string,
  syncType: "smb_app_state_sync" | "history"
) {
  return graphFetch(`/${phoneNumberId}/smb_app_data`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", sync_type: syncType }),
  });
}

export async function getPhoneNumberDetails(
  phoneNumberId: string,
  accessToken: string
): Promise<{ display_phone_number: string; verified_name: string }> {
  return graphFetch(
    `/${phoneNumberId}?fields=display_phone_number,verified_name`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
}

export type PhoneNumberStatus = {
  display_phone_number: string;
  verified_name: string;
  code_verification_status: string;
  quality_rating: string;
  name_status?: string;
  /** Estado del nombre que se envio a revision y todavia no reemplaza al actual. */
  new_name_status?: string;
  messaging_limit_tier?: string;
};

export async function getPhoneNumberStatus(
  phoneNumberId: string,
  accessToken: string
): Promise<PhoneNumberStatus> {
  return graphFetch(
    `/${phoneNumberId}?fields=display_phone_number,verified_name,code_verification_status,quality_rating,name_status,new_name_status,messaging_limit_tier`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
}

export type WabaStatus = {
  name: string;
  /** APPROVED, PENDING, REJECTED... la revision de la cuenta de WhatsApp Business. */
  account_review_status?: string;
  /**
   * verified, not_verified, pending... la verificacion del negocio dueño de
   * esta cuenta. Es por cuenta de WhatsApp (WABA), no por portafolio: dos
   * lineas del mismo cliente pueden salir distintas.
   */
  business_verification_status?: string;
  /**
   * Tramo de mensajeria vigente del negocio (TIER_250, TIER_2K...). Meta lo
   * aplica por portafolio desde oct 2025: el campo del numero puede seguir
   * mostrando el tramo viejo (250) cuando el negocio ya subio a 2.000.
   */
  whatsapp_business_manager_messaging_limit?: string;
};

const ORDEN_DE_TRAMOS = ["TIER_50", "TIER_250", "TIER_1K", "TIER_2K", "TIER_10K", "TIER_100K", "TIER_UNLIMITED"];

/** El tramo mas alto entre el del numero y el del negocio: es el que Meta aplica de verdad. */
export function tramoEfectivo(delNumero?: string | null, delNegocio?: string | null): string | undefined {
  const rango = (t?: string | null) => (t ? ORDEN_DE_TRAMOS.indexOf(t) : -1);
  return rango(delNegocio) > rango(delNumero) ? (delNegocio as string) : (delNumero ?? undefined);
}

/**
 * Estado de la cuenta de WhatsApp Business (WABA): su revision y la
 * verificacion del negocio dueño.
 *
 * Aqui se escribio que la verificacion del negocio exigia el permiso
 * business_management. Era falso para este campo: el 3 oct 2026 se comprobo
 * que el token del Embedded Signup lo lee sin problema desde la WABA. Lo que
 * si pide ese permiso es el limite de mensajes del PORTAFOLIO, que se lee
 * desde el nodo del negocio y no desde aqui.
 */
export async function getWabaStatus(wabaId: string, accessToken: string): Promise<WabaStatus> {
  return graphFetch(`/${wabaId}?fields=name,account_review_status,business_verification_status,whatsapp_business_manager_messaging_limit`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/**
 * Nombre del portafolio comercial (Business Manager) dueño de la cuenta de
 * WhatsApp. Va en una consulta aparte y nunca lanza: si el token del cliente no
 * puede leer ese campo, solo falta este dato y el resto de la tarjeta (calidad,
 * verificacion) no se ve afectado.
 */
export async function getPortafolioDeLaCuenta(wabaId: string, accessToken: string): Promise<string | null> {
  try {
    const r = (await graphFetch(`/${wabaId}?fields=owner_business_info`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })) as { owner_business_info?: { name?: string } };
    return r.owner_business_info?.name?.trim() || null;
  } catch {
    return null;
  }
}

export async function sendTextMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  body: string,
  // Quotes an earlier message ("swipe to reply") when set — Meta shows it
  // as a small reply preview above this message, same as the WhatsApp app.
  replyToWaMessageId?: string
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "text",
      text: { body },
      ...(replyToWaMessageId ? { context: { message_id: replyToWaMessageId } } : {}),
    }),
  });
}

/**
 * Reaccion con un emoji a un mensaje del cliente (dic 2026), como el toque
 * largo de WhatsApp. Un emoji por mensaje; uno nuevo reemplaza al anterior y
 * el texto vacio la quita. Meta solo la entrega sobre mensajes del cliente de
 * menos de 30 dias.
 */
export async function sendReaction(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  waMessageId: string,
  emoji: string
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "reaction",
      reaction: { message_id: waMessageId, emoji },
    }),
  });
}

/**
 * "Escribiendo..." en el WhatsApp del cliente (1 dic 2026). Meta lo muestra
 * hasta que llega la respuesta o hasta 25 segundos, y de paso marca como leido
 * el mensaje del cliente (palomitas azules), como haria una persona.
 */
export async function mostrarEscribiendo(phoneNumberId: string, accessToken: string, waMessageId: string): Promise<void> {
  await graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      status: "read",
      message_id: waMessageId,
      typing_indicator: { type: "text" },
    }),
  });
}

// Interactive reply buttons on a plain session message — no Meta approval
// needed (unlike template buttons), but only deliverable inside the 24h
// window like any other free-form message. Max 3 buttons, id max 256
// chars — the id is what comes back in the webhook when tapped, so it
// doubles as the automation-trigger payload.
export async function sendInteractiveButtonsMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  bodyText: string,
  buttons: { id: string; title: string }[]
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: bodyText },
        action: {
          buttons: buttons.slice(0, 3).map((b) => ({
            type: "reply",
            reply: { id: b.id, title: b.title.slice(0, 20) },
          })),
        },
      },
    }),
  });
}

/**
 * Lista desplegable ("Elegir horario") en un mensaje de sesion: hasta 10 filas, con
 * titulo de maximo 24 caracteres. Al tocar una, el webhook trae `list_reply` con su id.
 */
export async function sendInteractiveListMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  bodyText: string,
  boton: string,
  filas: { id: string; title: string }[]
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: bodyText },
        action: {
          button: boton.slice(0, 20),
          sections: [{ rows: filas.slice(0, 10).map((f) => ({ id: f.id, title: f.title.slice(0, 24) })) }],
        },
      },
    }),
  });
}

// A single "visit website" button on a plain session message — Meta's
// "cta_url" interactive type. Can't be mixed with reply buttons in the same
// message (WhatsApp only allows one or the other), so this is a distinct
// call from sendInteractiveButtonsMessage rather than a variant of it.
export async function sendInteractiveCtaUrlMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  bodyText: string,
  buttonText: string,
  url: string
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: bodyText },
        action: {
          name: "cta_url",
          parameters: { display_text: buttonText.slice(0, 20), url },
        },
      },
    }),
  });
}

export type MetaTemplate = {
  name: string;
  language: string;
  status: string;
  category: string;
  components: {
    type: string;
    format?: string;
    text?: string;
    buttons?: { type: string; text: string; url?: string }[];
  }[];
};

export async function listTemplates(
  wabaId: string,
  accessToken: string
): Promise<MetaTemplate[]> {
  const data = await graphFetch(
    `/${wabaId}/message_templates?fields=name,language,status,category,components&limit=100`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  return data.data as MetaTemplate[];
}

export type TemplateButtonInput =
  | { type: "URL"; text: string; url: string } // url may contain one {{1}}
  | { type: "QUICK_REPLY"; text: string };

export async function createMetaTemplate(
  wabaId: string,
  accessToken: string,
  input: {
    name: string;
    language: string;
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
    headerText?: string;
    headerMedia?: { format: "IMAGE" | "VIDEO" | "DOCUMENT"; handle: string };
    bodyText: string;
    footerText?: string;
    buttons?: TemplateButtonInput[];
    /**
     * Valor de muestra de cada variable, en orden. Meta los usa para revisar
     * la plantilla y son lo que ve el revisor: con ejemplos reales
     * ("23 de octubre") la aprueba mas rapido que con "valor2".
     */
    ejemplos?: string[];
  }
): Promise<{ id: string; status: string; category: string }> {
  const components: Record<string, unknown>[] = [];

  if (input.headerMedia) {
    components.push({
      type: "HEADER",
      format: input.headerMedia.format,
      example: { header_handle: [input.headerMedia.handle] },
    });
  } else if (input.headerText) {
    components.push({ type: "HEADER", format: "TEXT", text: input.headerText });
  }

  const bodyComponent: Record<string, unknown> = { type: "BODY", text: input.bodyText };
  // Meta rejects a body with {{n}} placeholders unless an example value is
  // supplied for each one — "Juan" stands in for the contact name, which is
  // what every current caller maps {{1}} to at send time.
  // Se cuenta por el indice mas alto, no por cuantas veces aparece: "Hola
  // {{1}}, gracias {{1}}" es UNA variable usada dos veces, y mandarle dos
  // ejemplos a Meta es tan invalido como no mandarle ninguno.
  const bodyVariableCount = cuantasVariables(input.bodyText);
  if (bodyVariableCount > 0) {
    bodyComponent.example = {
      body_text: [
        Array.from({ length: bodyVariableCount }, (_, i) => {
          const dado = input.ejemplos?.[i]?.trim();
          if (dado) return dado;
          return i === 0 ? "Juan" : `valor${i + 1}`;
        }),
      ],
    };
  }
  components.push(bodyComponent);

  if (input.footerText) {
    components.push({ type: "FOOTER", text: input.footerText });
  }

  if (input.buttons && input.buttons.length > 0) {
    components.push({
      type: "BUTTONS",
      buttons: input.buttons.map((b) => {
        if (b.type === "URL") {
          const hasVariable = /\{\{1\}\}/.test(b.url);
          return {
            type: "URL",
            text: b.text,
            url: b.url,
            ...(hasVariable ? { example: [`${b.url.replace(/\{\{1\}\}/, "ejemplo")}`] } : {}),
          };
        }
        // Tried setting an explicit payload here to work around a template
        // Quick Reply button never generating an inbound webhook event for
        // one account — reverted: Meta rejected template creation outright
        // ("esta cuenta no tiene acceso para crear plantillas... con cargas
        // útiles de respuestas rápidas") — an explicit payload is a
        // permission-gated feature this WABA doesn't have, not a free
        // choice. Back to relying on Meta's default (text-as-payload).
        return { type: "QUICK_REPLY", text: b.text };
      }),
    });
  }

  return graphFetch(`/${wabaId}/message_templates`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: input.name,
      language: input.language,
      category: input.category,
      components,
    }),
  });
}

export async function deleteMetaTemplate(
  wabaId: string,
  accessToken: string,
  templateName: string
): Promise<void> {
  await graphFetch(`/${wabaId}/message_templates?name=${encodeURIComponent(templateName)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

// Template media headers require the file to already exist on Meta's side
// as an "example" before the template can be submitted for review — done via
// the app-level Resumable Upload API (distinct from the phone-number media
// endpoint used for regular chat sends). Two steps: open a session sized for
// the file, then upload the bytes in one shot and get back a reusable handle.
export async function uploadTemplateHeaderExample(
  appId: string,
  accessToken: string,
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  const sessionRes = await fetch(
    `${GRAPH_BASE}/${appId}/uploads?file_name=${encodeURIComponent(filename)}&file_length=${buffer.byteLength}&file_type=${encodeURIComponent(mimeType)}&access_token=${encodeURIComponent(accessToken)}`,
    { method: "POST" }
  );
  const session = await sessionRes.json();
  if (!sessionRes.ok || !session.id) {
    throw new Error(session?.error?.message ?? "No se pudo iniciar la subida del archivo de ejemplo.");
  }

  const uploadRes = await fetch(`${GRAPH_BASE}/${session.id}`, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      "file_offset": "0",
    },
    body: new Uint8Array(buffer),
  });
  const uploaded = await uploadRes.json();
  if (!uploadRes.ok || !uploaded.h) {
    throw new Error(uploaded?.error?.message ?? "No se pudo subir el archivo de ejemplo a Meta.");
  }
  return uploaded.h as string;
}

// Uploads a file straight to Meta's media storage and returns its media id.
// Sending audio by id (instead of by link) makes Meta fetch/validate the
// file synchronously at upload time — sending by link instead defers that to
// an async CDN fetch that can succeed (message shows "delivered") while still
// leaving the recipient with an unplayable voice note ("no disponible").
export async function uploadMedia(
  phoneNumberId: string,
  accessToken: string,
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

  const res = await fetch(`${GRAPH_BASE}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message ?? "No se pudo subir el archivo a WhatsApp.");
  }
  return data.id as string;
}

export async function sendMediaMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  type: "image" | "audio" | "video" | "document",
  source: { link: string } | { id: string },
  filename?: string,
  caption?: string
): Promise<{ messages: { id: string }[] }> {
  const mediaObject: Record<string, unknown> = { ...source };
  if (type === "document") {
    // Sin `filename` WhatsApp muestra el documento como "Sin titulo". Cuando
    // no viene guardado, el nombre sale de la URL de subida, que lo conserva.
    const nombre = filename ?? ("link" in source ? nombreDeArchivoDeUrl(source.link) ?? undefined : undefined);
    if (nombre) mediaObject.filename = nombre;
  }
  // Audio messages don't support captions in the Cloud API.
  if (type !== "audio" && caption) mediaObject.caption = caption;

  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type,
      [type]: mediaObject,
    }),
  });
}

export async function getMediaUrl(
  mediaId: string,
  accessToken: string
): Promise<{ url: string; mime_type: string }> {
  return graphFetch(`/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function downloadMedia(url: string, accessToken: string): Promise<Blob> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error("No se pudo descargar el archivo multimedia.");
  return res.blob();
}

export async function sendTemplateMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  templateName: string,
  language: string,
  bodyParams?: string[],
  headerMedia?: { type: "image" | "video" | "document"; link: string; filename?: string },
  // Fills the one {{1}} a URL button's link is allowed to carry — e.g. the
  // contact's name appended to a tracking link. Index must match the
  // button's position among the template's URL/QUICK_REPLY buttons.
  buttonUrlParam?: { index: number; value: string },
  /** Lo que devuelve cada boton de respuesta rapida al tocarlo, en orden. Sin esto vuelve su texto. */
  quickReplyPayloads?: string[]
): Promise<{ messages: { id: string }[] }> {
  const template: Record<string, unknown> = { name: templateName, language: { code: language } };
  const components: Record<string, unknown>[] = [];

  if (headerMedia) {
    // Un encabezado de documento tambien necesita su nombre: sin el, la
    // plantilla llega con el PDF "Sin titulo" aunque el archivo tenga nombre.
    const contenido: Record<string, unknown> = { link: headerMedia.link };
    if (headerMedia.type === "document") {
      const nombre = headerMedia.filename ?? nombreDeArchivoDeUrl(headerMedia.link);
      if (nombre) contenido.filename = nombre;
    }
    components.push({
      type: "header",
      parameters: [{ type: headerMedia.type, [headerMedia.type]: contenido }],
    });
  }
  if (bodyParams && bodyParams.length > 0) {
    components.push({
      type: "body",
      parameters: bodyParams.map((text) => ({ type: "text", text })),
    });
  }
  if (buttonUrlParam) {
    components.push({
      type: "button",
      sub_type: "url",
      index: String(buttonUrlParam.index),
      parameters: [{ type: "text", text: buttonUrlParam.value }],
    });
  }
  quickReplyPayloads?.forEach((payload, i) =>
    components.push({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload }] })
  );
  if (components.length > 0) template.components = components;

  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "template",
      template,
    }),
  });
}

// ---------------------------------------------------------------------------
// Perfil de negocio de WhatsApp (lo que ve el cliente al abrir el perfil del
// numero): foto, descripcion, direccion, correo, sitios web y categoria.
// El nombre visible NO se edita por aqui: lo aprueba Meta en WhatsApp Manager.
// ---------------------------------------------------------------------------

export type BusinessProfile = {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profile_picture_url?: string;
  websites?: string[];
  vertical?: string;
};

export const BUSINESS_VERTICALS = [
  "UNDEFINED",
  "OTHER",
  "AUTO",
  "BEAUTY",
  "APPAREL",
  "EDU",
  "ENTERTAIN",
  "EVENT_PLAN",
  "FINANCE",
  "GROCERY",
  "GOVT",
  "HOTEL",
  "HEALTH",
  "NONPROFIT",
  "PROF_SERVICES",
  "RETAIL",
  "TRAVEL",
  "RESTAURANT",
  "NOT_A_BIZ",
] as const;

export async function getBusinessProfile(phoneNumberId: string, accessToken: string): Promise<BusinessProfile> {
  const data = await graphFetch(
    `/${phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  return (data?.data?.[0] ?? {}) as BusinessProfile;
}

export async function updateBusinessProfile(
  phoneNumberId: string,
  accessToken: string,
  profile: Partial<Omit<BusinessProfile, "profile_picture_url">> & { profile_picture_handle?: string }
): Promise<void> {
  await graphFetch(`/${phoneNumberId}/whatsapp_business_profile`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...profile }),
  });
}

// ---------------------------------------------------------------------------
// Plantillas de autenticacion (codigos de un solo uso)
// ---------------------------------------------------------------------------

/**
 * Crea la plantilla de autenticacion con boton "Copiar codigo".
 *
 * El texto lo fija Meta y no se puede personalizar: solo se elige si lleva el
 * descargo de seguridad y el aviso de caducidad. Por eso esta funcion no
 * recibe cuerpo — recibe las dos opciones y el nombre.
 */
export async function createAuthenticationTemplate(
  wabaId: string,
  accessToken: string,
  input: {
    name: string;
    language: string;
    /** "Por tu propia seguridad, no compartas este codigo." */
    conAvisoDeSeguridad?: boolean;
    /** "Este codigo caduca en N minutos." */
    minutosDeCaducidad?: number;
  }
) {
  const body: Record<string, unknown> = { type: "BODY" };
  if (input.conAvisoDeSeguridad) body.add_security_recommendation = true;

  const components: Record<string, unknown>[] = [body];
  if (input.minutosDeCaducidad) {
    components.push({ type: "FOOTER", code_expiration_minutes: input.minutosDeCaducidad });
  }
  components.push({
    type: "BUTTONS",
    buttons: [{ type: "OTP", otp_type: "COPY_CODE" }],
  });

  return graphFetch(`/${wabaId}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name,
      language: input.language,
      category: "AUTHENTICATION",
      components,
    }),
  });
}

/**
 * Envia un codigo con una plantilla de autenticacion.
 *
 * El codigo va dos veces y no es un descuido: una en el cuerpo (el texto que
 * lee la persona) y otra en el boton (lo que copia al portapapeles). Meta
 * rechaza el envio si falta cualquiera de las dos.
 */
export async function sendAuthenticationCode(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  templateName: string,
  language: string,
  codigo: string
): Promise<{ messages: { id: string }[] }> {
  return graphFetch(`/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...destinatario(to),
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [
          { type: "body", parameters: [{ type: "text", text: codigo }] },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: codigo }],
          },
        ],
      },
    }),
  });
}

// ---------------------------------------------------------------------------
// Bloquear contactos
//
// Bloqueo de verdad, del lado de Meta: WhatsApp deja de entregar los mensajes
// de esa persona a este numero. No es ocultarlos en el CRM.
//
// Distinto de `contacts.likely_blocked`, que es lo contrario: la sospecha de
// que el contacto nos bloqueo a nosotros, deducida de los fallos de entrega.
// ---------------------------------------------------------------------------

export type ResultadoBloqueo = {
  /** Numeros que quedaron bloqueados. */
  exitosos: string[];
  /** Numeros que Meta rechazo, con su motivo ya traducido. */
  fallidos: { numero: string; motivo: string }[];
};

function leerResultadoBloqueo(data: unknown, numeros: string[]): ResultadoBloqueo {
  const respuesta = data as {
    block_users?: {
      added_users?: { input?: string; wa_id?: string }[];
      failed_users?: { input?: string; errors?: { code: number; message?: string; title?: string }[] }[];
    };
  };

  const bloque = respuesta?.block_users;
  const exitosos = (bloque?.added_users ?? []).map((u) => u.input ?? u.wa_id ?? "").filter(Boolean);
  const fallidos = (bloque?.failed_users ?? []).map((u) => ({
    numero: u.input ?? "",
    motivo: traducirErrorMeta(u.errors?.[0]),
  }));

  // Si Meta no detalla nada, se da por bueno lo pedido: la respuesta de exito
  // simple ({"success":true}) no trae listas.
  if (exitosos.length === 0 && fallidos.length === 0) return { exitosos: numeros, fallidos: [] };
  return { exitosos, fallidos };
}

/** Bloquea uno o varios numeros en esta linea. */
export async function bloquearUsuarios(
  phoneNumberId: string,
  accessToken: string,
  numeros: string[]
): Promise<ResultadoBloqueo> {
  const data = await graphFetch(`/${phoneNumberId}/block_users`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      block_users: numeros.map((user) => ({ user })),
    }),
  });
  return leerResultadoBloqueo(data, numeros);
}

/** Quita el bloqueo. */
export async function desbloquearUsuarios(
  phoneNumberId: string,
  accessToken: string,
  numeros: string[]
): Promise<ResultadoBloqueo> {
  const data = await graphFetch(`/${phoneNumberId}/block_users`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      block_users: numeros.map((user) => ({ user })),
    }),
  });
  return leerResultadoBloqueo(data, numeros);
}

/** Los numeros bloqueados hoy en esta linea, segun Meta. */
export async function listarBloqueados(
  phoneNumberId: string,
  accessToken: string
): Promise<string[]> {
  const data = await graphFetch(`/${phoneNumberId}/block_users`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const lista = (data as { data?: { wa_id?: string }[] })?.data ?? [];
  return lista.map((u) => u.wa_id ?? "").filter(Boolean);
}

/** El estado actual en Meta de las plantillas con ese nombre (una por idioma). */
export async function estadoDePlantilla(
  wabaId: string,
  accessToken: string,
  nombre: string
): Promise<{ name: string; language: string; status: string; category: string }[]> {
  const data = await graphFetch(`/${wabaId}/message_templates?name=${encodeURIComponent(nombre)}&fields=name,language,status,category&limit=20`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return (data.data ?? []) as { name: string; language: string; status: string; category: string }[];
}
