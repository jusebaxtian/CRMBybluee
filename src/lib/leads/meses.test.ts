import { describe, expect, it } from "vitest";
import { finDelDia, inicioDelDia, mesDe, mesDelRango, textoDelRango, ultimosMeses, diaValido } from "./meses";

describe("meses de Leads", () => {
  it("arma el mes con su ultimo dia, tambien febrero bisiesto", () => {
    expect(mesDe(2026, 12)).toMatchObject({ desde: "2026-12-01", hasta: "2026-12-31", texto: "Diciembre 2026", corto: "Dic 2026" });
    expect(mesDe(2028, 2).hasta).toBe("2028-02-29");
    expect(mesDe(2026, 2).hasta).toBe("2026-02-28");
  });

  it("cuenta los meses en hora de Colombia: el 1 de enero a las 2 a. m. UTC todavia es diciembre", () => {
    const meses = ultimosMeses(3, Date.parse("2027-01-01T02:00:00Z"));
    expect(meses.map((m) => m.desde)).toEqual(["2026-12-01", "2026-11-01", "2026-10-01"]);
  });

  it("cruza el año hacia atras", () => {
    expect(ultimosMeses(4, Date.parse("2027-02-10T15:00:00Z")).map((m) => m.corto)).toEqual(["Feb 2027", "Ene 2027", "Dic 2026", "Nov 2026"]);
  });

  it("reconoce un mes completo y nada mas", () => {
    expect(mesDelRango("2026-12-01", "2026-12-31")?.texto).toBe("Diciembre 2026");
    expect(mesDelRango("2026-12-01", "2026-12-30")).toBeNull();
    expect(mesDelRango("2026-12-02", "2026-12-31")).toBeNull();
    expect(mesDelRango(null, null)).toBeNull();
  });

  it("describe el rango", () => {
    expect(textoDelRango("2026-11-01", "2026-11-30")).toBe("Noviembre 2026");
    expect(textoDelRango(null, null)).toBeNull();
    expect(textoDelRango("2026-12-05", null)).toMatch(/^desde el 5/);
  });

  it("el dia va de medianoche a medianoche en Colombia", () => {
    expect(inicioDelDia("2026-12-01")).toBe("2026-12-01T05:00:00.000Z");
    expect(finDelDia("2026-12-31")).toBe("2027-01-01T04:59:59.999Z");
  });

  it("solo acepta fechas reales", () => {
    expect(diaValido("2026-12-31")).toBe("2026-12-31");
    expect(diaValido("2026-13-01")).toBeNull();
    expect(diaValido("hoy")).toBeNull();
    expect(diaValido(undefined)).toBeNull();
  });
});
