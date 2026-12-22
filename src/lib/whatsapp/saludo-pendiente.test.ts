import { describe, expect, it } from "vitest";
import { debeSaludar, NOTA_PARA_LA_IA, SALUDO_PENDIENTE_POR_DEFECTO, textoDelSaludo } from "./saludo-pendiente-texto";

describe("saludo cuando el primer mensaje llega vacio (0212)", () => {
  it("usa el texto de la cuenta o el de siempre", () => {
    expect(textoDelSaludo("  Hola, bienvenido a la clínica  ")).toBe("Hola, bienvenido a la clínica");
    expect(textoDelSaludo("   ")).toBe(SALUDO_PENDIENTE_POR_DEFECTO);
    expect(textoDelSaludo(null)).toBe(SALUDO_PENDIENTE_POR_DEFECTO);
    expect(textoDelSaludo("a".repeat(1500))).toHaveLength(1000);
  });

  it("solo saluda en un chat nuevo, sin respuesta y si el mensaje sigue sin llegar", () => {
    expect(debeSaludar({ sigueVacio: true, mensajesAntes: 0, mensajesDespues: 0 })).toBe(true);
    expect(debeSaludar({ sigueVacio: false, mensajesAntes: 0, mensajesDespues: 0 })).toBe(false);
    expect(debeSaludar({ sigueVacio: true, mensajesAntes: 3, mensajesDespues: 0 })).toBe(false);
    expect(debeSaludar({ sigueVacio: true, mensajesAntes: 0, mensajesDespues: 1 })).toBe(false);
  });

  it("el saludo por defecto y la nota de la IA no delatan el problema", () => {
    for (const t of [SALUDO_PENDIENTE_POR_DEFECTO]) expect(t).not.toMatch(/carg|error|problema|repet|lleg/i);
    expect(NOTA_PARA_LA_IA).toMatch(/No menciones/);
  });
});
