import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { limpiarTexto, formatearMonto } from "@/lib/soporte/pdf";
import { pesosEnLetras } from "@/lib/soporte/numero-a-letras";

/**
 * Cuenta de cobro de un pago, con el formato del modelo de Sebastian
 * ("CUENTA DE COBRO 001.docx", 1 dic 2026). Solo la descarga el administrador
 * de la plataforma desde la ficha del cliente. Es distinta del "soporte" que
 * ve el cliente en Facturacion. Los datos de quien cobra y su firma vienen del
 * servidor (CUENTA_COBRO_* y el archivo de la firma), nunca del repositorio.
 */

/** El concepto del modelo. Los datos personales de quien cobra NO van en el codigo. */
export const CONCEPTO_CUENTA_DE_COBRO = "Servicios profesionales de marketing digital";

/** Quien cobra: nombre, cedula y forma de pago. Vienen de la configuracion privada del servidor. */
export type Cobrador = { nombre: string; cedula: string; formaDePago: string };

/**
 * Lee al cobrador de las variables de entorno del servidor (CUENTA_COBRO_*).
 * Son datos personales de Sebastian: viven en el .env del VPS, no en el
 * repositorio. Devuelve null si falta alguno.
 */
export function cobradorDelServidor(env: Record<string, string | undefined> = process.env): Cobrador | null {
  const nombre = env.CUENTA_COBRO_NOMBRE?.trim();
  const cedula = env.CUENTA_COBRO_CEDULA?.trim();
  const formaDePago = env.CUENTA_COBRO_FORMA_PAGO?.trim();
  return nombre && cedula && formaDePago ? { nombre, cedula, formaDePago } : null;
}

export type DatosCuentaDeCobro = {
  /** "2026-001". */
  numero: string;
  fecha: Date;
  montoCentavos: number;
  moneda: string;
  cliente: {
    nombre: string;
    documentoTipo: string | null;
    documentoNumero: string | null;
    direccion: string | null;
  };
  cobrador: Cobrador;
  /** Logo (PNG) para el encabezado. Sin el, el encabezado va solo con el nombre. */
  logoPng?: Uint8Array | null;
  /** Firma (PNG con fondo transparente). Sin ella queda la linea para firmar a mano. */
  firmaPng?: Uint8Array | null;
};

const VERDE = rgb(0.086, 0.639, 0.29); // #16a34a
const TINTA = rgb(0.067, 0.067, 0.067);
const GRIS = rgb(0.42, 0.45, 0.44);
const ANCHO = 595.28; // A4
const ALTO = 841.89;
const MARGEN = 64;

const TIPOS: Record<string, string> = { NIT: "NIT", CC: "C.C.", CE: "C.E.", OTRO: "Documento" };

/** "2026-001": el año del pago y el consecutivo del soporte (SC-000123 -> 123). */
export function numeroDeCuentaDeCobro(fecha: Date, consecutivoSoporte: string): string {
  const anio = new Date(fecha.getTime() - 5 * 3_600_000).getUTCFullYear();
  const n = Number(consecutivoSoporte.replace(/\D/g, "")) || 0;
  return `${anio}-${String(n).padStart(3, "0")}`;
}

/** "30 de sept. de 2026", en hora de Colombia. */
export function fechaCorta(fecha: Date): string {
  return fecha.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });
}

/** "$ 212.765,96" o "$ 89.000": con centavos solo si los hay, como el modelo. */
export function montoDelModelo(centavos: number): string {
  const conCentavos = centavos % 100 !== 0;
  return `$ ${(centavos / 100).toLocaleString("es-CO", { minimumFractionDigits: conCentavos ? 2 : 0, maximumFractionDigits: 2 })}`;
}

function envolver(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of texto.split(" ")) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(prueba, tamano) > ancho && actual) {
      lineas.push(actual);
      actual = palabra;
    } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}

export async function generarCuentaDeCobro(d: DatosCuentaDeCobro): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Cuenta de cobro N° ${d.numero}`);
  pdf.setAuthor("Bybluee CRM");
  const page: PDFPage = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ancho = ANCHO - MARGEN * 2;
  const t = (s: string, f: PDFFont) => limpiarTexto(s, f);

  // --- Encabezado: logo + "Bybluee / CRM" y las dos lineas (verde y negra) del modelo.
  let y = ALTO - 48;
  let xTexto = MARGEN;
  if (d.logoPng) {
    try {
      const logo = await pdf.embedPng(d.logoPng);
      page.drawImage(logo, { x: MARGEN, y: y - 58, width: 58, height: 58 });
      xTexto = MARGEN + 72;
    } catch {
      // Sin logo, el encabezado sigue con el nombre.
    }
  }
  page.drawText("Bybluee", { x: xTexto, y: y - 30, size: 26, font: negrita, color: TINTA });
  page.drawText("C R M", { x: xTexto + 2, y: y - 50, size: 10.5, font: negrita, color: VERDE });
  y -= 76;
  page.drawRectangle({ x: 0, y, width: ANCHO, height: 3.2, color: VERDE });
  page.drawRectangle({ x: 0, y: y - 4.4, width: ANCHO, height: 1.4, color: TINTA });
  y -= 44;

  // --- Titulo y fecha.
  const titulo = t(`CUENTA DE COBRO N° ${d.numero}`, negrita);
  page.drawText(titulo, { x: (ANCHO - negrita.widthOfTextAtSize(titulo, 15)) / 2, y, size: 15, font: negrita, color: TINTA });
  y -= 30;
  page.drawText(t(fechaCorta(d.fecha), normal), { x: MARGEN, y, size: 11, font: normal, color: TINTA });
  y -= 34;

  const etiqueta = (texto: string) => {
    page.drawText(texto, { x: MARGEN, y, size: 11, font: negrita, color: TINTA });
    y -= 18;
  };
  const linea = (texto: string) => {
    for (const l of envolver(t(texto, normal), normal, 11, ancho)) {
      page.drawText(l, { x: MARGEN, y, size: 11, font: normal, color: TINTA });
      y -= 16;
    }
  };

  etiqueta("DEBE A:");
  linea(d.cobrador.nombre);
  linea(`Cédula: ${d.cobrador.cedula}`);
  y -= 16;

  etiqueta("LA SUMA DE:");
  const monto = d.moneda === "COP" ? montoDelModelo(d.montoCentavos) : formatearMonto(d.montoCentavos, d.moneda);
  linea(`${pesosEnLetras(d.montoCentavos)} (${monto})`);
  y -= 16;

  etiqueta("POR CONCEPTO DE:");
  linea(CONCEPTO_CUENTA_DE_COBRO);
  linea(`Cliente: ${d.cliente.nombre}`);
  if (d.cliente.documentoNumero) {
    linea(`${TIPOS[d.cliente.documentoTipo ?? ""] ?? "Documento"}: ${d.cliente.documentoNumero}`);
  }
  if (d.cliente.direccion) linea(d.cliente.direccion);
  y -= 16;

  etiqueta("FORMA DE PAGO:");
  linea(d.cobrador.formaDePago);
  y -= 34;

  // --- Firma.
  let altoFirma = 60;
  if (d.firmaPng) {
    try {
      const firma = await pdf.embedPng(d.firmaPng);
      const anchoFirma = 118;
      altoFirma = (firma.height / firma.width) * anchoFirma;
      page.drawImage(firma, { x: MARGEN, y: y - altoFirma, width: anchoFirma, height: altoFirma });
    } catch {
      // Firma ilegible: queda la linea para firmar a mano.
    }
  }
  y -= altoFirma + 6;
  page.drawLine({ start: { x: MARGEN, y }, end: { x: MARGEN + 190, y }, thickness: 0.8, color: TINTA });
  y -= 15;
  page.drawText(d.cobrador.nombre, { x: MARGEN, y, size: 10.5, font: negrita, color: TINTA });
  y -= 14;
  page.drawText(t(`C.C. ${d.cobrador.cedula}`, normal), { x: MARGEN, y, size: 10, font: normal, color: GRIS });

  // --- Pie: linea verde, "Bybluee CRM" y el sitio.
  page.drawRectangle({ x: 0, y: 62, width: ANCHO, height: 2, color: VERDE });
  page.drawText("Bybluee", { x: MARGEN - 30, y: 38, size: 12, font: negrita, color: TINTA });
  page.drawText("CRM", { x: MARGEN - 30 + negrita.widthOfTextAtSize("Bybluee ", 12) + 2, y: 38, size: 12, font: negrita, color: VERDE });
  const sitio = "crmbybluee.blue";
  page.drawText(sitio, { x: ANCHO - (MARGEN - 30) - normal.widthOfTextAtSize(sitio, 11), y: 38, size: 11, font: normal, color: GRIS });

  return pdf.save();
}
