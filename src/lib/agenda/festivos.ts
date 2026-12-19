/** Festivos de Colombia (Ley Emiliani). Puro: se calculan, no hay que actualizarlos cada año. */

const clave = (d: Date) => d.toISOString().slice(0, 10);
const utc = (anio: number, mes: number, dia: number) => new Date(Date.UTC(anio, mes - 1, dia));
const mas = (d: Date, dias: number) => new Date(d.getTime() + dias * 86_400_000);
/** El mismo dia si es lunes; si no, el lunes siguiente. */
const alLunes = (d: Date) => mas(d, (8 - d.getUTCDay()) % 7);

/** Domingo de Pascua (algoritmo gregoriano de Meeus). */
function pascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return utc(anio, Math.floor(n / 31), (n % 31) + 1);
}

const porAnio = new Map<number, Set<string>>();

export function festivosDe(anio: number): Set<string> {
  const ya = porAnio.get(anio);
  if (ya) return ya;
  const p = pascua(anio);
  const fijos = [[1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25]].map(([m, d]) => utc(anio, m, d));
  const trasladados = [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].map(([m, d]) => alLunes(utc(anio, m, d)));
  // Jueves y Viernes Santo, Ascension, Corpus Christi y Sagrado Corazon.
  const dePascua = [-3, -2, 43, 64, 71].map((n) => mas(p, n));
  const todos = new Set([...fijos, ...trasladados, ...dePascua].map(clave));
  porAnio.set(anio, todos);
  return todos;
}

/** `dia` en formato "2026-12-25". */
export function esFestivo(dia: string): boolean {
  return festivosDe(Number(dia.slice(0, 4))).has(dia);
}
