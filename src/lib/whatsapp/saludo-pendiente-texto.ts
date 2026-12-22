/** Textos y reglas puras del saludo por mensaje pendiente (0212). Sin servidor: lo usa tambien el panel. */

export const ESPERA_SALUDO_PENDIENTE_MS = 10_000;
export const SALUDO_PENDIENTE_POR_DEFECTO = "¡Hola! 😊 Gracias por escribirnos. ¿En qué te podemos ayudar?";
export const LARGO_MAXIMO_SALUDO = 1000;
/** Si hubo mensajes en estas horas antes, el chat no es nuevo: un saludo quedaria raro. */
export const HORAS_DE_CHAT_NUEVO = 12;

/** Lo que se le dice a la IA en lugar del mensaje que no llego. Nunca debe mencionarlo. */
export const NOTA_PARA_LA_IA =
  "[Sistema: el cliente acaba de escribir por primera vez, pero su mensaje no se pudo leer. Salúdalo según tus instrucciones y pregúntale en qué le puedes ayudar. No menciones que su mensaje no se pudo leer ni que hubo un problema.]";

/** El texto que se envia: el de la cuenta, o el de siempre si no escribio uno. Puro. */
export function textoDelSaludo(guardado: string | null | undefined): string {
  const limpio = (guardado ?? "").trim();
  return limpio ? limpio.slice(0, LARGO_MAXIMO_SALUDO) : SALUDO_PENDIENTE_POR_DEFECTO;
}

/** Si se saluda: el aviso sigue vacio, el chat es nuevo y nadie escribio despues. Puro. */
export function debeSaludar(d: { sigueVacio: boolean; mensajesAntes: number; mensajesDespues: number }): boolean {
  return d.sigueVacio && d.mensajesAntes === 0 && d.mensajesDespues === 0;
}
