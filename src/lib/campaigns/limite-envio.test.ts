import { describe, expect, it } from "vitest";
import { errorDeLimite, evaluarLimite, rangoRecomendado } from "./limite-envio";

describe("limite de envio de Meta", () => {
  it("recomienda entre el 40 % y el 60 % del limite", () => {
    expect(rangoRecomendado(250)).toEqual({ min: 100, max: 150 });
    expect(rangoRecomendado(2000)).toEqual({ min: 800, max: 1200 });
    expect(rangoRecomendado(1000)).toEqual({ min: 400, max: 600 });
  });

  it("clasifica segun la cantidad de contactos", () => {
    const linea = { tipo: "limite", limite: 250, usadoHoy: 30 } as const;
    expect(evaluarLimite(linea, 120).estado).toBe("recomendado");
    expect(evaluarLimite(linea, 150).estado).toBe("recomendado");
    expect(evaluarLimite(linea, 200).estado).toBe("alto");
    expect(evaluarLimite(linea, 250).estado).toBe("alto");
    expect(evaluarLimite(linea, 251).estado).toBe("excede");
    expect(evaluarLimite(linea, 120).disponibleHoy).toBe(220);
  });

  it("solo bloquea por encima del limite", () => {
    const linea = { tipo: "limite", limite: 250, usadoHoy: 0 } as const;
    expect(errorDeLimite(linea, 250)).toBeNull();
    expect(errorDeLimite(linea, 300)).toContain("tu límite en Meta es de 250");
    expect(errorDeLimite(linea, 300)).toContain("100 a 150");
  });

  it("no bloquea si no se conoce el limite o no hay limite", () => {
    expect(errorDeLimite({ tipo: "desconocido" }, 99_999)).toBeNull();
    expect(errorDeLimite({ tipo: "sin_limite" }, 99_999)).toBeNull();
  });
});
