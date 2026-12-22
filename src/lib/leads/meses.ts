/**
 * Meses para filtrar Admin > Leads y las campañas que salen de ahi. Colombia
 * no cambia de hora, asi que el mes se arma con fechas "AAAA-MM-DD" y la hora
 * la pone quien consulta (-05:00).
 */

const NOMBRES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export type Mes = { desde: string; hasta: string; texto: string; corto: string };

const dos = (n: number) => String(n).padStart(2, "0");

/** El mes (1-12) de un año: primer y ultimo dia, y su nombre. Puro. */
export function mesDe(anio: number, mes: number): Mes {
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const nombre = NOMBRES[mes - 1];
  return {
    desde: `${anio}-${dos(mes)}-01`,
    hasta: `${anio}-${dos(mes)}-${dos(ultimo)}`,
    texto: `${nombre[0].toUpperCase()}${nombre.slice(1)} ${anio}`,
    corto: `${nombre[0].toUpperCase()}${nombre.slice(1, 3)} ${anio}`,
  };
}

/** Los ultimos `cuantos` meses en hora de Colombia, el actual primero. */
export function ultimosMeses(cuantos = 6, ahora: number = Date.now()): Mes[] {
  const hoy = new Date(ahora - 5 * 3_600_000);
  const lista: Mes[] = [];
  for (let i = 0; i < cuantos; i++) {
    const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - i, 1));
    lista.push(mesDe(d.getUTCFullYear(), d.getUTCMonth() + 1));
  }
  return lista;
}

/** Si el rango es exactamente un mes completo, ese mes; si no, null. Puro. */
export function mesDelRango(desde: string | null, hasta: string | null): Mes | null {
  const m = desde ? /^(\d{4})-(\d{2})-01$/.exec(desde) : null;
  if (!m) return null;
  const mes = mesDe(Number(m[1]), Number(m[2]));
  return mes.hasta === hasta ? mes : null;
}

/** Texto corto de un rango de dias para los titulos ("1 dic 2026 – 15 dic 2026"). Puro. */
export function textoDelRango(desde: string | null, hasta: string | null): string | null {
  const mes = mesDelRango(desde, hasta);
  if (mes) return mes.texto;
  const dia = (d: string) =>
    new Date(`${d}T12:00:00-05:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });
  if (desde && hasta) return `${dia(desde)} – ${dia(hasta)}`;
  if (desde) return `desde el ${dia(desde)}`;
  if (hasta) return `hasta el ${dia(hasta)}`;
  return null;
}

/** "AAAA-MM-DD" valido o null. */
export const diaValido = (dia?: string | null) => (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(dia)) ? dia : null);

/** Inicio y fin de un dia de Colombia, en ISO. */
export const inicioDelDia = (dia: string) => new Date(`${dia}T00:00:00-05:00`).toISOString();
export const finDelDia = (dia: string) => new Date(`${dia}T23:59:59.999-05:00`).toISOString();
