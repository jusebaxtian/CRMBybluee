import { describe, expect, it } from "vitest";
import { cambiosAntesDe, textoDelCambioDeAsesor, type CambioDeAsesor } from "./messages-scroll-area";

const cambio = (over: Partial<CambioDeAsesor>): CambioDeAsesor => ({
  id: "1",
  de_nombre: "Ana",
  a_nombre: "Luis",
  a_agente: "u2",
  por_nombre: "Sebastián",
  por_usuario: "u9",
  created_at: "2026-12-10T15:00:00Z",
  ...over,
});

describe("cambio de asesor en el chat", () => {
  it("dice de quien a quien y quien lo hizo", () => {
    expect(textoDelCambioDeAsesor(cambio({}))).toBe("Estaba asignado a Ana y pasó a Luis. Acción realizada por Sebastián.");
    expect(textoDelCambioDeAsesor(cambio({ a_agente: null, a_nombre: null }))).toBe(
      "Estaba asignado a Ana y pasó a sin asesor. Acción realizada por Sebastián."
    );
    expect(textoDelCambioDeAsesor(cambio({ por_usuario: null, por_nombre: null }))).toContain("Acción automática del sistema");
  });

  it("se pinta entre los mensajes que le corresponden", () => {
    const c = [cambio({ id: "a", created_at: "2026-12-10T10:00:00Z" }), cambio({ id: "b", created_at: "2026-12-10T12:00:00Z" })];
    expect(cambiosAntesDe(c, null, "2026-12-10T11:00:00Z").map((x) => x.id)).toEqual(["a"]);
    expect(cambiosAntesDe(c, "2026-12-10T11:00:00Z", "2026-12-10T13:00:00Z").map((x) => x.id)).toEqual(["b"]);
    expect(cambiosAntesDe(c, "2026-12-10T12:30:00.000+00:00", "2026-12-10T13:00:00Z")).toEqual([]);
  });
});
