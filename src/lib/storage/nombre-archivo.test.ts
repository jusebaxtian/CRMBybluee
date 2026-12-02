import { describe, expect, it } from "vitest";
import { nombreParaRuta } from "@/lib/storage/nombre-archivo";

describe("nombreParaRuta", () => {
  it("arregla el comprobante que fallaba (2 dic 2026)", () => {
    expect(nombreParaRuta("2026-12-01T05-34 Transacción n.º 29724025237281785-29621273124223669 (1) (1).pdf")).toBe(
      "2026-12-01T05-34-Transaccion-n.-29724025237281785-29621273124223669-1-1-.pdf".replace("-1-1-.pdf", "-1-1.pdf")
    );
  });

  it("solo deja letras, numeros, punto, guion y guion bajo", () => {
    const r = nombreParaRuta("Cotización #5 ñandú & café [final].jpg");
    expect(r).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(r.endsWith(".jpg")).toBe(true);
    expect(r).toContain("nandu");
  });

  it("nombres vacios o raros no quedan vacios", () => {
    expect(nombreParaRuta("")).toBe("archivo");
    expect(nombreParaRuta("😀😀.png")).toBe("archivo.png");
  });

  it("no toca un nombre que ya es seguro", () => {
    expect(nombreParaRuta("foto_2026-12-02.png")).toBe("foto_2026-12-02.png");
  });
});
