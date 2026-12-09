import { describe, expect, it } from "vitest";
import { ETAPAS } from "@/lib/fidelidad/etapas";
import { cuandoSale } from "./rutas-del-plan";

const de = (c: string) => cuandoSale(ETAPAS.find((e) => e.clave === c)!);

describe("cuándo sale cada etapa", () => {
  it("se lee como lo diría una persona", () => {
    expect(de("bienvenida")).toBe("Día 0 · al pagar (al instante)");
    expect(de("onb_ruta")).toBe("Día 0 · 5 min después");
    expect(de("onb_agente_ia")).toBe("Día 4");
    expect(de("vence_7_dias")).toBe("7 días antes de vencer");
    expect(de("vence_hoy")).toBe("El día que vence");
    expect(de("vencio_ayer")).toBe("1 día después de vencer");
    expect(de("demo_termina_manana")).toBe("1 día antes de que termine");
    expect(de("demo_termino")).toBe("1 día después de terminar");
    expect(de("registro_sin_plan")).toBe("Al registrarse sin plan");
  });
  it("ninguna etapa queda sin decir cuándo", () => {
    for (const e of ETAPAS) expect(cuandoSale(e)).not.toBe("Al ocurrir");
  });
});
