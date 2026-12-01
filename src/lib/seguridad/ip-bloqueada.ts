/**
 * IPs bloqueadas (0196). El proxy pregunta en cada pedido si la IP del visitante
 * esta bloqueada; para no ir a la base cada vez, la respuesta se guarda 60 s en
 * memoria. Al desbloquear, puede tardar hasta un minuto en volver a entrar.
 */

const CACHE_MS = 60_000;
const cache = new Map<string, { bloqueada: boolean; hasta: number }>();

/** IPs que nunca se bloquean: la red interna del servidor y la propia maquina. */
export function esIpInterna(ip: string): boolean {
  return /^(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1$|fc|fd)/i.test(ip);
}

/**
 * La IP real del visitante. Nginx pone X-Real-IP con la direccion de quien se
 * conecta; X-Forwarded-For lo puede inventar el navegador, asi que no se usa.
 */
export function ipDelVisitante(headers: Headers): string | null {
  const ip = headers.get("x-real-ip")?.trim();
  return ip || null;
}

export async function estaBloqueada(ip: string | null, consultar: (ip: string) => Promise<boolean>): Promise<boolean> {
  if (!ip || esIpInterna(ip)) return false;
  const ahora = Date.now();
  const guardada = cache.get(ip);
  if (guardada && guardada.hasta > ahora) return guardada.bloqueada;
  let bloqueada = false;
  try {
    bloqueada = await consultar(ip);
  } catch {
    // Si la base no responde, no se bloquea a nadie (mejor dejar pasar que tumbar el CRM).
    return guardada?.bloqueada ?? false;
  }
  if (cache.size > 5000) cache.clear();
  cache.set(ip, { bloqueada, hasta: ahora + CACHE_MS });
  return bloqueada;
}

/** Validacion simple de IPv4 / IPv6 para el formulario del admin. */
export function esIpValida(ip: string): boolean {
  const v4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  const v6 = /^[0-9a-f:]+$/i;
  return v4.test(ip) || (ip.includes(":") && v6.test(ip));
}

export const PAGINA_BLOQUEADA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acceso bloqueado</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#04140f;color:#ecfdf5;font-family:system-ui,sans-serif;text-align:center;padding:24px}h1{font-size:22px;margin:0 0 8px}p{color:#9fbfb2;margin:0;font-size:14px;max-width:42ch}</style></head>
<body><div><h1>Acceso bloqueado</h1><p>No es posible acceder a Bybluee CRM desde esta conexión. Si crees que es un error, escríbenos a soporte.</p></div></body></html>`;
