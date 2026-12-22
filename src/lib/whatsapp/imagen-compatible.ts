import sharp from "sharp";

/**
 * WhatsApp solo envia imagenes JPG o PNG. El navegador decide el tipo por la
 * extension, asi que un WebP renombrado a ".png" pasaba la revision, Meta
 * aprobaba la plantilla con el y luego rechazaba TODOS los envios (131053).
 * Caso Comunica Marketing, 22 dic 2026: 240 de 240 fallidos.
 * Aqui se mira el contenido real del archivo y, si no es JPG/PNG, se convierte.
 */

export type TipoDeImagen = "jpeg" | "png" | "webp" | "gif" | "heic" | "avif" | "bmp" | "tiff";

/** El formato real por los primeros bytes, sin importar el nombre. Puro. */
export function tipoRealDeImagen(b: Uint8Array): TipoDeImagen | null {
  const ascii = (desde: number, hasta: number) => String.fromCharCode(...b.slice(desde, hasta));
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(0, 4) === "GIF8") return "gif";
  if (ascii(0, 2) === "BM") return "bmp";
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return "tiff";
  if (ascii(4, 8) === "ftyp") {
    const marca = ascii(8, 12);
    if (marca.startsWith("avi")) return "avif";
    if (["heic", "heix", "mif1", "msf1", "heim", "heis", "hevc"].includes(marca)) return "heic";
  }
  return null;
}

export type ImagenLista = { buffer: Buffer; mime: "image/jpeg" | "image/png"; nombre: string; convertida: boolean };

/** Deja la imagen en JPG o PNG. Si no se puede leer, lanza un error con un texto para el usuario. */
export async function imagenCompatible(entrada: Buffer, nombre: string): Promise<ImagenLista> {
  const tipo = tipoRealDeImagen(entrada);
  if (tipo === "jpeg") return { buffer: entrada, mime: "image/jpeg", nombre: conExtension(nombre, "jpg", true), convertida: false };
  if (tipo === "png") return { buffer: entrada, mime: "image/png", nombre: conExtension(nombre, "png", true), convertida: false };
  try {
    const buffer = await sharp(entrada, { animated: false }).rotate().flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
    return { buffer, mime: "image/jpeg", nombre: conExtension(nombre, "jpg"), convertida: true };
  } catch {
    throw new Error("No se pudo leer la imagen. Súbela en JPG o PNG (WhatsApp no acepta otros formatos).");
  }
}

/** Cambia la extension; con `soloSiFalta`, respeta .jpeg/.jpg ya correctas. Puro. */
export function conExtension(nombre: string, ext: "jpg" | "png", soloSiFalta = false): string {
  const base = nombre.replace(/\.[^./\\]+$/, "") || "imagen";
  const actual = (nombre.match(/\.([^./\\]+)$/)?.[1] ?? "").toLowerCase();
  if (soloSiFalta && (actual === ext || (ext === "jpg" && actual === "jpeg"))) return nombre;
  return `${base}.${ext}`;
}
