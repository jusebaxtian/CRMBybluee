/**
 * Valores en letras para la cuenta de cobro ("Ochenta y nueve mil PESOS M/CTE").
 * Español de Colombia: "un millón", "veintiún mil", "ciento uno".
 */

const UNIDADES = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
const DIEZ_A_VEINTINUEVE = [
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** 0 a 999. */
function hastaMil(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cien";
  const c = Math.floor(n / 100);
  const resto = n % 100;
  let texto = CENTENAS[c];
  if (resto > 0) {
    let dos: string;
    if (resto < 10) dos = UNIDADES[resto];
    else if (resto < 30) dos = DIEZ_A_VEINTINUEVE[resto - 10];
    else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      dos = DECENAS[d] + (u ? ` y ${UNIDADES[u]}` : "");
    }
    texto = texto ? `${texto} ${dos}` : dos;
  }
  return texto;
}

/** "uno" se acorta a "un" delante de "mil", "millón" o "pesos" ("veintiún mil", "un millón"). */
function apocopar(texto: string): string {
  return texto.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
}

/** Entero en letras, en minúsculas. 0 -> "cero". Hasta 999.999.999.999. */
export function enteroEnLetras(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones > 0) {
    partes.push(millones === 1 ? "un millón" : `${apocopar(enteroEnLetras(millones))} millones`);
  }
  if (miles > 0) partes.push(miles === 1 ? "mil" : `${apocopar(hastaMil(miles))} mil`);
  if (resto > 0) partes.push(hastaMil(resto));
  return partes.join(" ");
}

/**
 * Valor en pesos en letras, como en la cuenta de cobro del modelo:
 * "Ochenta y nueve mil PESOS M/CTE" o "... con noventa y seis céntimos PESOS M/CTE".
 * "De" va cuando el valor termina en millón(es) exactos: "Un millón de PESOS".
 */
export function pesosEnLetras(centavos: number): string {
  const pesos = Math.floor(centavos / 100);
  const cent = Math.round(centavos % 100);
  let texto = apocopar(enteroEnLetras(pesos));
  if (pesos > 0 && pesos % 1_000_000 === 0) texto += " de";
  if (cent > 0) texto += ` con ${apocopar(enteroEnLetras(cent))} céntimos`;
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} PESOS M/CTE`;
}
