import { describe, expect, it } from "vitest";
import { cuposLibres, enVentanaDeAgenda, esCupoValido, todosLosCupos } from "./asesoria-navidad";

describe("asesoria de Navidad", () => {
  it("son 20 horarios: 4 dias x 5 horas, en hora de Bogota", () => {
    const cupos = todosLosCupos();
    expect(cupos).toHaveLength(20);
    expect(cupos[0]).toEqual({ inicio: "2026-12-26T14:00:00.000Z", fin: "2026-12-26T15:00:00.000Z" });
    expect(cupos[2].inicio).toBe("2026-12-26T19:00:00.000Z"); // 2 p. m.
    expect(cupos[19].inicio).toBe("2026-12-29T21:00:00.000Z"); // 4 p. m. del 29
  });

  it("solo se agenda el 23 y el 24 (hora de Bogota)", () => {
    expect(enVentanaDeAgenda(Date.parse("2026-12-22T23:59:59-05:00"))).toBe(false);
    expect(enVentanaDeAgenda(Date.parse("2026-12-23T00:00:00-05:00"))).toBe(true);
    expect(enVentanaDeAgenda(Date.parse("2026-12-24T23:59:59-05:00"))).toBe(true);
    expect(enVentanaDeAgenda(Date.parse("2026-12-25T00:00:00-05:00"))).toBe(false);
  });

  it("quita lo ocupado en el calendario y lo ya reservado", () => {
    const ahora = Date.parse("2026-12-23T10:00:00-05:00");
    const libres = cuposLibres(
      [{ start: "2026-12-26T09:30:00-05:00", end: "2026-12-26T10:15:00-05:00" }],
      ["2026-12-27T14:00:00-05:00"],
      ahora
    );
    expect(libres).toHaveLength(17);
    expect(libres[0].inicio).toBe("2026-12-26T19:00:00.000Z");
    expect(libres.some((c) => c.inicio === "2026-12-27T19:00:00.000Z")).toBe(false);
  });

  it("solo acepta horarios de la lista", () => {
    expect(esCupoValido("2026-12-28T15:00:00-05:00")).not.toBeNull();
    expect(esCupoValido("2026-12-28T12:00:00-05:00")).toBeNull();
    expect(esCupoValido("basura")).toBeNull();
  });
});
