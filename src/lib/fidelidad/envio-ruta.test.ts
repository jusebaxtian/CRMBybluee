import { describe, expect, it } from "vitest";
import { CONFIG_POR_DEFECTO, motivoParaOmitir, type Decision } from "./envio";
import { ETAPAS } from "./etapas";

const ruta = ETAPAS.find((e) => e.clave === "onb_ruta")!;
const decision: Decision = {
  workspaceId: "w1",
  negocio: "Tienda",
  telefono: "573001112233",
  telefonos: ["573001112233"],
  etapa: ruta,
  periodo: "2026-12-09",
  parametros: ["Carlos"],
  accion: "enviar",
};
const ctx = (previos: { etapa: string; estado: string; hace: number }[], ahora = new Date("2026-12-09T15:00:00-05:00")) => ({
  config: { ...CONFIG_POR_DEFECTO, etapasApagadas: [] },
  hoy: "2026-12-09",
  ahora,
  previos: previos.map((p) => {
    const t = new Date(ahora.getTime() - p.hace * 60_000).toISOString();
    return { workspace_id: "w1", etapa: p.etapa, periodo: "2026-12-09", estado: p.estado, creado_el: t, actualizado_el: t };
  }),
  contactos: new Map(),
  respuestas: new Map(),
});

describe("ruta de arranque tras la bienvenida", () => {
  it("espera a que salga la bienvenida", () => {
    expect(motivoParaOmitir(decision, ctx([]))).toBe("Espera a que salga la bienvenida");
    expect(motivoParaOmitir(decision, ctx([{ etapa: "bienvenida", estado: "fallido", hace: 20 }]))).toBe("Espera a que salga la bienvenida");
  });
  it("sale 5 minutos después, aunque ese día ya recibió la bienvenida", () => {
    expect(motivoParaOmitir(decision, ctx([{ etapa: "bienvenida", estado: "enviado", hace: 2 }]))).toMatch(/5 min/);
    expect(motivoParaOmitir(decision, ctx([{ etapa: "bienvenida", estado: "enviado", hace: 6 }]))).toBeNull();
  });
  it("no sale dos veces ni si ese día ya hubo otro mensaje distinto", () => {
    expect(motivoParaOmitir(decision, ctx([{ etapa: "bienvenida", estado: "enviado", hace: 30 }, { etapa: "onb_ruta", estado: "enviado", hace: 10 }]))).toBe(
      "Ya enviado en este periodo"
    );
    expect(
      motivoParaOmitir(decision, ctx([{ etapa: "bienvenida", estado: "enviado", hace: 30 }, { etapa: "conectar_2_dias", estado: "enviado", hace: 10 }]))
    ).toBe("Ya recibió un mensaje hoy");
  });
});
