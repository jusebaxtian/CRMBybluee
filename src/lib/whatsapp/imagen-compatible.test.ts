import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { conExtension, imagenCompatible, tipoRealDeImagen } from "./imagen-compatible";

const enBytes = (s: string, extra: number[] = []) => new Uint8Array([...Array.from(s, (c) => c.charCodeAt(0)), ...extra, ...new Array(16).fill(0)]);

describe("imagen compatible con WhatsApp", () => {
  it("reconoce el formato real por el contenido", () => {
    expect(tipoRealDeImagen(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(12).fill(0)]))).toBe("jpeg");
    expect(tipoRealDeImagen(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array(12).fill(0)]))).toBe("png");
    expect(tipoRealDeImagen(enBytes("RIFF\0\0\0\0WEBPVP8X"))).toBe("webp");
    expect(tipoRealDeImagen(enBytes("GIF89a"))).toBe("gif");
    expect(tipoRealDeImagen(enBytes("\0\0\0\x18ftypheic"))).toBe("heic");
    expect(tipoRealDeImagen(new Uint8Array(4))).toBeNull();
  });

  it("corrige la extension sin tocar la que ya esta bien", () => {
    expect(conExtension("cuponapp.png", "jpg")).toBe("cuponapp.jpg");
    expect(conExtension("foto.jpeg", "jpg", true)).toBe("foto.jpeg");
    expect(conExtension("sin-extension", "png")).toBe("sin-extension.png");
  });

  it("convierte un WebP disfrazado de .png a JPG", async () => {
    const webp = await sharp({ create: { width: 20, height: 10, channels: 4, background: "#ff0000" } }).webp().toBuffer();
    const r = await imagenCompatible(webp, "cuponapp.png");
    expect(r.convertida).toBe(true);
    expect(r.mime).toBe("image/jpeg");
    expect(r.nombre).toBe("cuponapp.jpg");
    expect(tipoRealDeImagen(r.buffer)).toBe("jpeg");
  });

  it("deja igual un PNG real y rechaza lo que no es imagen", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#00ff00" } }).png().toBuffer();
    const r = await imagenCompatible(png, "logo.png");
    expect(r.convertida).toBe(false);
    expect(r.buffer).toBe(png);
    await expect(imagenCompatible(Buffer.from("no soy una imagen, solo texto"), "x.png")).rejects.toThrow(/JPG o PNG/);
  });
});
