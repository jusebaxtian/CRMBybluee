type MensajeParaReacciones = {
  direction: string;
  message_type: string;
  body: string | null;
  wa_message_id?: string | null;
  context_wa_message_id?: string | null;
};

/**
 * Reacciones vigentes por mensaje, como en WhatsApp: cada lado (el cliente y
 * tu equipo) tiene a lo sumo UNA reaccion por mensaje; la mas reciente
 * reemplaza a la anterior y una reaccion vacia la quita. Devuelve, por el
 * `wa_message_id` del mensaje reaccionado, los emojis a pintar (primero el del
 * cliente, luego el tuyo).
 *
 * `mensajes` debe venir en orden cronologico.
 */
export function reaccionesPorMensaje(mensajes: MensajeParaReacciones[]): Map<string, string[]> {
  const resultado = new Map<string, string[]>();
  for (const [id, r] of reaccionesPorLado(mensajes)) {
    resultado.set(id, [r.cliente, r.equipo].filter((e): e is string => !!e));
  }
  return resultado;
}

export type ReaccionesDeUnMensaje = { cliente?: string; equipo?: string };

/**
 * Lo mismo, separado por lado: el chat necesita saber cual es la reaccion de
 * tu equipo para marcarla en la barra y quitarla al tocarla otra vez.
 * Solo incluye mensajes con al menos una reaccion vigente.
 */
export function reaccionesPorLado(mensajes: MensajeParaReacciones[]): Map<string, ReaccionesDeUnMensaje> {
  const porMensaje = new Map<string, ReaccionesDeUnMensaje>();
  for (const m of mensajes) {
    if (m.message_type !== "reaction" || !m.context_wa_message_id) continue;
    const lado = m.direction === "in" ? "cliente" : "equipo";
    const actual = porMensaje.get(m.context_wa_message_id) ?? {};
    const emoji = m.body?.trim();
    if (emoji) actual[lado] = emoji;
    else delete actual[lado];
    porMensaje.set(m.context_wa_message_id, actual);
  }

  for (const [id, r] of porMensaje) if (!r.cliente && !r.equipo) porMensaje.delete(id);
  return porMensaje;
}
