/**
 * Espera a que el servidor conteste antes de refrescar la pagina (18 dic 2026).
 *
 * Al volver a la app, el celular tarda uno o dos segundos en recuperar la red.
 * Si router.refresh() sale en ese instante y falla, Next recarga la pagina
 * COMPLETA; esa recarga tambien falla y la persona veia "Sin conexion" aunque
 * la plataforma estuviera bien. Con esta espera el refresco sale cuando ya hay
 * red, y mientras tanto la pantalla se queda como estaba.
 */
const ESPERAS_MS = [300, 600, 1000, 2000, 4000];
const LIMITE_POR_INTENTO_MS = 4000;

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function responde(): Promise<boolean> {
  const corte = new AbortController();
  const limite = setTimeout(() => corte.abort(), LIMITE_POR_INTENTO_MS);
  try {
    return (await fetch("/api/version", { cache: "no-store", signal: corte.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(limite);
  }
}

/** Termina en true cuando el servidor contesta, o en false si `seguir` deja de cumplirse. */
export async function esperarServidor(seguir: () => boolean): Promise<boolean> {
  for (let intento = 0; seguir(); intento++) {
    if (await responde()) return true;
    await dormir(ESPERAS_MS[Math.min(intento, ESPERAS_MS.length - 1)]);
  }
  return false;
}
