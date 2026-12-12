/**
 * Traduce los errores de Meta a español claro, con la causa y qué hacer.
 *
 * Meta responde en inglés, con códigos y enlaces larguísimos ("Message failed
 * to send because your WhatsApp Business account currency is not configured.
 * Visit https://business.facebook.com/billing_hub/..."). Aquí se convierte en
 * una frase que el dueño del negocio entiende y puede accionar.
 *
 * Se usa en dos sitios: los avisos de entrega que llegan por webhook
 * (ingest.ts) y cualquier llamada a la API de Meta que falle (graph.ts:
 * enviar, crear plantillas, conectar la línea).
 */

export type ErrorMeta = {
  code?: number;
  error_subcode?: number;
  title?: string;
  message?: string;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: { details?: string };
};

/** Códigos con traducción propia. Vistos en producción salvo donde se indica. */
const POR_CODIGO: Record<number, string> = {
  // --- Ventana de 24 horas -------------------------------------------------
  131047:
    "Pasaron más de 24 horas desde el último mensaje del cliente. Para reabrir la conversación tienes que enviarle una plantilla aprobada.",
  131051:
    "Ese tipo de mensaje no se puede enviar por la API de WhatsApp. Envíalo como texto, imagen, video, audio o documento.",

  // --- Destinatario --------------------------------------------------------
  131026:
    "WhatsApp no pudo entregar el mensaje a este número. Puede que no tenga WhatsApp, esté mal escrito, use una versión muy vieja de la app o no haya aceptado los términos nuevos de WhatsApp. Revisa que sea un celular con código de país (ej: 573001234567); si el número está bien, el problema es del lado de esa persona.",
  131050:
    "Esta persona pidió no recibir más mensajes de marketing de tu negocio. Solo podrás escribirle si ella te escribe primero.",
  130472:
    "Este número está dentro de una prueba interna de WhatsApp que limita los mensajes de negocios. No es un problema de tu cuenta; vuelve a intentar más adelante.",

  // --- Límites y calidad ---------------------------------------------------
  131048:
    "Meta frenó los envíos de este número: muchas personas bloquearon o reportaron tus mensajes, o estás enviando más de lo que permite el límite diario de tu línea. Baja el volumen, divide los envíos en varios días, envía solo a quien te conoce y responde los chats que llegan.",
  131056:
    "Le enviaste demasiados mensajes seguidos a esta misma persona. Espera unos minutos antes de volver a escribirle.",
  130429:
    "Estás enviando más rápido de lo que Meta permite para tu línea. Los envíos se reintentan solos; si se repite, divide la campaña en tandas más pequeñas.",
  131049:
    "Meta bloqueó este mensaje de marketing para cuidar la experiencia del usuario (recibe demasiada publicidad). No es un problema de tu cuenta ni del CRM: espacia los envíos y varía el contenido.",
  130497:
    "Tu cuenta no puede enviar mensajes a números de ese país. Revisa que el número tenga el código de país correcto; si está bien, pide a Meta en business.facebook.com/direct-support que habilite ese país.",

  // --- Cuenta y facturación ------------------------------------------------
  // 131031 NO es de pago (ese es 131042). Visto en ~25 espacios: Meta bloquea
  // la cuenta para revisarla, la API no lo muestra en ningún lado y se levanta
  // sola entre 15 minutos y unos 2 días (más en cuentas recién conectadas).
  131031:
    "Meta bloqueó temporalmente tu cuenta de WhatsApp Business mientras la revisa. No es un problema de pago ni del CRM. Normalmente se levanta solo entre unas horas y 2 días (las líneas recién conectadas tardan más): no sigas enviando mientras tanto y contesta desde el celular si lo necesitas. Si pasan más de 48 horas, abre un caso con Meta en business.facebook.com/direct-support.",
  131037:
    "Meta todavía no aprueba el nombre visible de tu línea. Mientras tanto puede limitar o rechazar envíos: revisa el estado del nombre en WhatsApp Manager → Números de teléfono.",
  131045:
    "El registro de tu número en la API de WhatsApp quedó dañado. Desconecta la línea y vuelve a conectarla desde Configuración.",
  131057:
    "Tu cuenta de WhatsApp Business está en mantenimiento por parte de Meta. Espera un rato y vuelve a intentar.",
  131042:
    "Falta configurar el pago en Meta: tu cuenta de WhatsApp Business no tiene moneda o método de pago, o quedó un cobro sin pagar. Entra a business.facebook.com → Facturación y pagos → Cuentas de pago, elige país y moneda (se elige una sola vez) y agrega una tarjeta de crédito habilitada para compras internacionales.",
  133000:
    "Quedó a medias una desconexión anterior del número en Meta. Desconecta la línea y vuelve a conectarla desde Configuración.",
  133005:
    "El PIN de verificación en dos pasos del número no coincide. Si no lo recuerdas, cámbialo en WhatsApp Manager → Números de teléfono → Configuración y vuelve a conectar la línea.",
  133010: "El número no está registrado en la API de WhatsApp. Conéctalo de nuevo desde Configuración.",
  133016:
    "Meta está reintentando registrar tu número; espera unos minutos y vuelve a intentar. Si sigue, desconecta y conecta la línea otra vez.",

  // --- Plantillas ----------------------------------------------------------
  132000:
    "La plantilla espera otra cantidad de datos de los que se enviaron. Abre Plantillas y revisa que cada variable ({{1}}, {{2}}…) tenga indicado con qué se rellena.",
  132001:
    "Esa plantilla no existe en la línea desde la que estás enviando. Recuerda que las plantillas pertenecen a la cuenta de WhatsApp de cada número: créala eligiendo esa línea, o envía desde la línea donde sí existe.",
  132005: "El texto de la plantilla es más largo de lo que permite WhatsApp. Acórtalo y vuelve a enviarla a aprobación.",
  132007: "El formato de la plantilla no cumple las reglas de Meta. Revisa el texto, las variables y los botones.",
  132012:
    "Falta el archivo del encabezado de la plantilla (imagen, video o documento). Abre la plantilla en el CRM y súbele el archivo del encabezado antes de enviarla.",
  132015: "La plantilla está pausada por Meta por baja calidad (mucha gente la reportó o la ignoró). Usa otra o mejora el mensaje.",
  132016: "La plantilla fue deshabilitada por Meta por baja calidad. Crea una nueva con otro mensaje.",
  132068: "El formulario de WhatsApp (Flow) que usa esta plantilla está bloqueado en Meta. Revísalo en WhatsApp Manager o usa otra plantilla.",
  132069: "El formulario de WhatsApp (Flow) que usa esta plantilla ya no existe o fue despublicado. Usa otra plantilla.",

  // --- Contenido y archivos ------------------------------------------------
  131053:
    "Meta no aceptó el archivo: el formato no es compatible, pesa demasiado o no se pudo descargar. Envíalo en un formato admitido (imagen JPG/PNG hasta 5 MB, video MP4 hasta 16 MB, documento PDF hasta 100 MB).",
  131008:
    "Al mensaje le falta un dato obligatorio. Si es una plantilla, revisa que todas sus variables y el encabezado tengan con qué rellenarse; si sigue, escríbenos a soporte.",
  131009:
    "Un dato del mensaje no es válido. Revisa que el número tenga código de país y que el texto, los botones y las variables no estén vacíos.",
  131052:
    "WhatsApp no pudo descargar el archivo que te enviaron o que intentas enviar. Pide que lo reenvíen, o vuelve a subir el archivo e inténtalo de nuevo.",

  // --- Permisos y sesión ---------------------------------------------------
  190: "La conexión con Meta expiró. Vuelve a conectar tu WhatsApp desde Configuración.",
  200:
    "Tu usuario de Meta no tiene permisos suficientes sobre esta cuenta de WhatsApp. Pide al administrador del portafolio que te dé control total en business.facebook.com → Configuración → Cuentas de WhatsApp, y vuelve a conectar la línea.",
  10:
    "Meta rechazó la acción por permisos: la conexión de esta línea no tiene acceso suficiente. Desconecta la línea y vuelve a conectarla desde Configuración, aceptando todos los permisos que pide Meta. Si sigue, escríbenos a soporte.",
  368: "Meta bloqueó temporalmente esta acción por actividad inusual. Espera un rato y vuelve a intentar.",

  // --- Genéricos -----------------------------------------------------------
  131000: "Meta tuvo un error interno al procesar el mensaje. No es un problema de tu cuenta: vuelve a intentar en unos minutos.",
  131016:
    "El servicio de WhatsApp de Meta está caído en este momento. No es un problema de tu cuenta: vuelve a intentar más tarde.",
  131021: "El número de destino es el mismo de tu línea y no puedes escribirte a ti mismo. Prueba enviando a otro número.",
  133: "Meta no pudo procesar la solicitud en este momento. Vuelve a intentar en unos minutos.",
  135000:
    "Meta rechazó el mensaje sin dar un motivo específico. Suele pasar con plantillas mal formadas o datos que no coinciden: revisa la plantilla y sus variables.",
  80007: "Alcanzaste el límite de solicitudes a Meta por ahora. Espera unos minutos y vuelve a intentar.",
  4: "Alcanzaste el límite de solicitudes a Meta por ahora. Espera unos minutos y vuelve a intentar.",
};

/** Subcódigos (error_subcode) que merecen su propio mensaje. */
const POR_SUBCODIGO: Record<number, string> = {
  2388023:
    "Ese nombre de plantilla está bloqueado porque acabas de eliminar una con el mismo nombre. Meta reserva el nombre un tiempo: crea la plantilla con otro nombre (por ejemplo, agregándole _2).",
  2388339:
    "Esa cuenta de WhatsApp no acepta plantillas: el número fue movido a otra cuenta en Meta. Escríbenos a soporte para reasignar la línea.",
  2388042: "La plantilla ya existe con ese nombre e idioma. Usa otro nombre o edita la existente.",
  3441034:
    "Ese número no se puede conectar: ya está usado en la app de WhatsApp o en otra cuenta de WhatsApp Business. Bórralo de la app (Ajustes → Cuenta → Eliminar cuenta) o libéralo de la otra cuenta, espera unos minutos y vuelve a conectarlo. Si quieres seguir usando la app en el celular, conéctalo en modo coexistencia.",
  3441038:
    "Ese número pertenece a otro portafolio de negocios en Meta. Pídele al dueño de esa cuenta que lo libere, o conéctalo desde ese mismo portafolio.",
};

/** Frases en inglés de Meta que aparecen sin código útil. */
const POR_TEXTO: { busca: RegExp; texto: string }[] = [
  {
    busca: /currency is not configured/i,
    texto: POR_CODIGO[131042],
  },
  {
    busca: /unsettled payments/i,
    texto:
      "Tu cuenta de WhatsApp Business tiene cobros pendientes de pago en Meta. Entra a business.facebook.com → Facturación y pagos, paga el saldo y agrega un método de pago válido.",
  },
  {
    busca: /no payment method is set up/i,
    texto:
      "Tu cuenta de WhatsApp Business no tiene método de pago. Entra a business.facebook.com → Facturación y pagos → Cuentas de pago y agrega una tarjeta.",
  },
  {
    busca: /errors? related to your payment method/i,
    texto:
      "Meta no pudo cobrar con tu método de pago (tarjeta vencida, sin cupo o rechazada). Agrega una tarjeta nueva en business.facebook.com → Facturación y pagos.",
  },
  {
    busca: /account (has been|is) locked|business account is locked/i,
    texto: POR_CODIGO[131031],
  },
  {
    busca: /business has blocked the end user|end user is blocked by the business/i,
    texto:
      "Tú bloqueaste a esta persona en WhatsApp, así que no se le pueden enviar mensajes. Desbloquéala desde la app de WhatsApp Business o desde WhatsApp Manager si quieres volver a escribirle.",
  },
  {
    busca: /incorrect certificate|re-register on Cloud API/i,
    texto: POR_CODIGO[131045],
  },
  {
    busca: /restrictions on how many messages can be sent from this phone number/i,
    texto: POR_CODIGO[131048],
  },
  {
    busca: /part of an experiment/i,
    texto: POR_CODIGO[130472],
  },
  {
    busca: /stop receiving marketing messages/i,
    texto: POR_CODIGO[131050],
  },
  {
    busca: /maintain a healthy ecosystem engagement/i,
    texto: POR_CODIGO[131049],
  },
  {
    busca: /header component parameter should not be empty/i,
    texto: POR_CODIGO[132012],
  },
  {
    busca: /does not exist in (es|en)/i,
    texto: POR_CODIGO[132001],
  },
  {
    busca: /Invalid OAuth access token|Session has expired|access token/i,
    texto: POR_CODIGO[190],
  },
  {
    busca: /Business Solution Provider/i,
    texto: "Esta acción no está disponible con los permisos actuales de la app de Meta.",
  },
  {
    busca: /rate limit|too many calls/i,
    texto: POR_CODIGO[80007],
  },
];

/**
 * Devuelve el error en español. Si no hay traducción, deja el texto original
 * de Meta (sin el enlace gigante) para no perder información.
 */
export function traducirErrorMeta(error: ErrorMeta | null | undefined): string {
  if (!error) return "No se pudo completar la acción en WhatsApp. Vuelve a intentar en unos minutos.";

  if (error.error_subcode && POR_SUBCODIGO[error.error_subcode]) return POR_SUBCODIGO[error.error_subcode];
  if (error.code && POR_CODIGO[error.code]) return POR_CODIGO[error.code];

  const crudo = [error.error_user_msg, error.error_data?.details, error.message, error.title]
    .filter(Boolean)
    .join(" · ");
  for (const { busca, texto } of POR_TEXTO) {
    if (busca.test(crudo)) return texto;
  }

  // Sin traducción: se deja el texto de Meta pero sin URLs kilométricas.
  const limpio = crudo.replace(/https?:\/\/\S+/g, "").replace(/\s{2,}/g, " ").trim();
  return limpio || "No se pudo completar la acción en WhatsApp.";
}

/** Igual, pero anteponiendo "No se pudo enviar:" para avisos de entrega. */
export function traducirErrorEnvio(error: ErrorMeta): string {
  return `No se pudo enviar: ${traducirErrorMeta(error)}`;
}

/**
 * Prefijo del aviso de 131060. El chat lo usa para mostrar "pendiente" en vez
 * de "no compatible", y el webhook para reconocer el mensaje si llega despues.
 */
export const AVISO_PENDIENTE = "WhatsApp todavía no le entregó al CRM el contenido de este mensaje.";

const TIPOS_SIN_SOPORTE: Record<string, string> = {
  edit: "El cliente editó un mensaje. WhatsApp no le pasa las ediciones al CRM: mira el texto nuevo en el celular.",
  poll: "El cliente envió una encuesta. WhatsApp no le pasa las encuestas al CRM: mírala en el celular.",
  view_once: "El cliente envió una foto o video de «ver una vez». WhatsApp no se lo pasa al CRM: pídele que lo envíe como foto o video normal.",
};

/**
 * Error de un mensaje ENTRANTE (lo escribio el cliente, nadie "envio" nada).
 * Antes se usaba el texto de envios ("No se pudo enviar: ... no se puede
 * enviar por la API"), que culpaba al negocio de algo que no hizo.
 */
export function traducirErrorEntrante(error: ErrorMeta, tipoSinSoporte?: string | null): string {
  // 131060: pasa sobre todo con el primer mensaje de un cliente en lineas en
  // coexistencia; en el celular se ve «Esperando el mensaje» hasta abrir la app.
  if (error.code === 131060) {
    return `${AVISO_PENDIENTE} Pasa a veces con el primer mensaje de un cliente cuando la línea está en coexistencia con la app de WhatsApp Business. Míralo en el celular (si dice «Esperando el mensaje», abre la app para que cargue) y respóndele desde aquí con normalidad.`;
  }
  if (error.code === 131051) {
    if (tipoSinSoporte && TIPOS_SIN_SOPORTE[tipoSinSoporte]) return TIPOS_SIN_SOPORTE[tipoSinSoporte];
    return "WhatsApp no le pasa este tipo de mensaje al CRM (encuestas, «ver una vez», ubicación en tiempo real, mensajes editados…). Míralo en el celular o pídele que lo envíe como texto, foto o documento.";
  }
  return traducirErrorMeta(error);
}
