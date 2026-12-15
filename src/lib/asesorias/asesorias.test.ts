import { describe, expect, it } from "vitest";
import {
  ASESORIAS,
  claveDeDia,
  descripcionDeAsesoria,
  horarioValido,
  horariosLibres,
  limpiarMotivo,
  limpiarNombre,
  todosLosHorarios,
} from "./asesorias";

const antes = Date.parse("2026-12-15T12:00:00-05:00");

describe("mañanas de asesoria", () => {
  it("son 7 por dia: 30 minutos y 5 de descanso, de 7 a 11 a. m.", () => {
    const h = todosLosHorarios();
    expect(h).toHaveLength(21);
    expect(h.slice(0, 7).map((x) => x.inicio.slice(11, 16))).toEqual(["12:00", "12:35", "13:10", "13:45", "14:20", "14:55", "15:30"]);
    expect(h[6].fin).toBe("2026-12-16T16:00:00.000Z"); // 11 a. m.
    expect([...new Set(h.map((x) => claveDeDia(x.inicio)))]).toEqual([...ASESORIAS.dias]);
    for (let i = 1; i < 7; i++) expect(Date.parse(h[i].inicio) - Date.parse(h[i - 1].fin)).toBe(5 * 60_000);
  });

  it("quita lo reservado, lo ocupado en Google y lo que ya esta encima", () => {
    const libres = horariosLibres(
      [{ start: "2026-12-16T08:00:00-05:00", end: "2026-12-16T08:30:00-05:00" }],
      ["2026-12-17T07:00:00-05:00"],
      antes
    );
    // 7:35 a 8:05 y 8:10 a 8:40 chocan con la reunion de las 8.
    expect(libres).toHaveLength(18);
    expect(horariosLibres([], [], Date.parse("2026-12-16T07:06:00-05:00"))[0].inicio).toBe("2026-12-16T13:10:00.000Z");
    expect(horariosLibres([], [], Date.parse("2026-12-18T11:00:00-05:00"))).toHaveLength(0);
  });

  it("solo acepta horarios de la lista y por venir", () => {
    expect(horarioValido("2026-12-18T10:30:00-05:00", antes)).not.toBeNull();
    expect(horarioValido("2026-12-18T10:00:00-05:00", antes)).toBeNull();
    expect(horarioValido("basura", antes)).toBeNull();
    expect(horarioValido("2026-12-16T07:00:00-05:00", Date.parse("2026-12-16T09:00:00-05:00"))).toBeNull();
  });

  it("el nombre y el motivo no llevan enlaces", () => {
    expect(limpiarNombre("  María  José O'Neill ")).toBe("María José O'Neill");
    expect(limpiarNombre("Gana en https://x.co")).toBeNull();
    expect(limpiarNombre("premio.com")).toBeNull();
    expect(limpiarMotivo("Mira https://malo.co/x ya")).toBe("Mira [enlace] ya");
    expect(limpiarMotivo("hey")).toBeNull();
  });

  it("la descripcion cabe en la Agenda (2.000)", () => {
    const t = descripcionDeAsesoria({
      nombre: "n".repeat(80),
      tipo: "nuevo",
      telefono: "+573001234567",
      correo: "c".repeat(200),
      motivo: "m".repeat(500),
    });
    expect(t.length).toBeLessThan(2000);
  });
});
