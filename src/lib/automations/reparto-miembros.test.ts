import { describe, expect, it } from "vitest";
import { soloMiembros } from "./engine";

const reparto = [
  { agent_id: "borrada", percent: 15 },
  { agent_id: "lisbeth", percent: 15 },
  { agent_id: "karin", percent: 14 },
];

describe("reparto por porcentaje con asesores borrados", () => {
  it("saca del reparto a quien ya no está en el equipo", () => {
    expect(soloMiembros(reparto, new Set(["lisbeth", "karin"])).map((d) => d.agent_id)).toEqual(["lisbeth", "karin"]);
  });
  it("si no se pudo leer el equipo, no filtra", () => {
    expect(soloMiembros(reparto, null)).toHaveLength(3);
  });
  it("si nadie del reparto sigue, queda vacío (no asigna a un fantasma)", () => {
    expect(soloMiembros(reparto, new Set(["otra"]))).toEqual([]);
  });
});
