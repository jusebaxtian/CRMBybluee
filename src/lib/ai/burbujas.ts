/**
 * Ritmo "de persona" para el vendedor de IA (Juanes, 1 dic 2026): Sebastian
 * pidio que no responda en 0 segundos ni mande textos muy largos. Aqui solo va
 * la parte pura (partir y medir pausas); el envio esta en agent.ts.
 */

/** Espera minima desde que llega el mensaje hasta la primera respuesta. */
export const ESPERA_MINIMA_MS = 3000;
/** Tope del retraso que elige cada cuenta para su agente (0211). */
export const RETRASO_MAXIMO_S = 60;
/** Meta quita el "escribiendo..." a los 25 segundos: se repite antes. */
export const REPETIR_ESCRIBIENDO_MS = 20_000;

/** Segundos de retraso validos: entero entre 0 y el tope; lo demas, 0. */
export function retrasoValido(valor: unknown): number {
  const n = Math.round(Number(valor));
  return Number.isFinite(n) ? Math.min(RETRASO_MAXIMO_S, Math.max(0, n)) : 0;
}
/** Como mucho, cuantos mensajes separados manda por respuesta. */
export const MAX_BURBUJAS = 3;
/** Un parrafo mas largo que esto se parte por frases. */
const LARGO_DE_BURBUJA = 280;

/** Parte la respuesta en mensajes cortos: por parrafos, y los muy largos por frases. Maximo 3. */
export function partirEnBurbujas(texto: string): string[] {
  const limpio = texto.trim();
  if (!limpio) return [];

  const partes: string[] = [];
  for (const parrafo of limpio.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (parrafo.length <= LARGO_DE_BURBUJA || parrafo.includes("\n")) {
      partes.push(parrafo);
      continue;
    }
    // Parrafo largo de corrido: se junta frase a frase hasta el largo de una burbuja.
    let actual = "";
    for (const frase of parrafo.match(/[^.!?¿¡]*[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [parrafo]) {
      if (actual && (actual + frase).trim().length > LARGO_DE_BURBUJA) {
        partes.push(actual.trim());
        actual = "";
      }
      actual += frase;
    }
    if (actual.trim()) partes.push(actual.trim());
  }

  // Muchos parrafos cortos (o un saludo suelto) se juntan para no mandar diez mensajes.
  const juntas: string[] = [];
  for (const p of partes) {
    const ultima = juntas[juntas.length - 1];
    if (ultima !== undefined && (ultima.length < 60 || p.length < 40) && (ultima + "\n" + p).length <= LARGO_DE_BURBUJA) {
      juntas[juntas.length - 1] = `${ultima}\n${p}`;
    } else {
      juntas.push(p);
    }
  }

  if (juntas.length <= MAX_BURBUJAS) return juntas;
  return [...juntas.slice(0, MAX_BURBUJAS - 1), juntas.slice(MAX_BURBUJAS - 1).join("\n\n")];
}

/** Pausa con "escribiendo..." antes de la siguiente burbuja: mas larga cuanto mas texto (1,2 a 3,5 s). */
export function pausaAntesDe(burbuja: string): number {
  return Math.min(3500, 1200 + burbuja.length * 12);
}
