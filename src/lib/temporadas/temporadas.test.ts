import { describe, it, expect } from "vitest";
import { esDiaDeInocentes, temporadaActiva } from "@/lib/temporadas/temporadas";

// Las horas se dan en Bogotá (UTC-5): "00:00 en Bogotá" es 05:00 UTC.
const bogota = (iso: string) => new Date(`${iso}-05:00`).getTime();

describe("Halloween: del 28 al 31 de octubre de 2026", () => {
  it("el 27 todavía no", () => {
    expect(temporadaActiva(bogota("2026-10-27T23:59:59"))).toBeNull();
  });

  it("se enciende a la medianoche del 28 y sigue hasta el último segundo del 31", () => {
    expect(temporadaActiva(bogota("2026-10-28T00:00:00"))).toBe("halloween");
    expect(temporadaActiva(bogota("2026-10-30T12:00:00"))).toBe("halloween");
    expect(temporadaActiva(bogota("2026-10-31T23:59:59"))).toBe("halloween");
  });

  it("se apaga solo el 1 de noviembre", () => {
    expect(temporadaActiva(bogota("2026-11-01T00:00:00"))).toBeNull();
  });
});

describe("Diciembre de 2026: luces, velitas, Navidad, Nochebuena y Año Nuevo", () => {
  it("el 30 de noviembre todavía no hay nada", () => {
    expect(temporadaActiva(bogota("2026-11-30T23:59:59"))).toBeNull();
  });

  it("del 1 al 6: luces y arbolito", () => {
    expect(temporadaActiva(bogota("2026-12-01T00:00:00"))).toBe("diciembre");
    expect(temporadaActiva(bogota("2026-12-06T23:59:59"))).toBe("diciembre");
  });

  it("el 7: noche de velitas", () => {
    expect(temporadaActiva(bogota("2026-12-07T00:00:00"))).toBe("velitas");
    expect(temporadaActiva(bogota("2026-12-07T23:59:59"))).toBe("velitas");
  });

  it("del 8 al 23: gorro de Navidad", () => {
    expect(temporadaActiva(bogota("2026-12-08T00:00:00"))).toBe("navidad");
    expect(temporadaActiva(bogota("2026-12-23T23:59:59"))).toBe("navidad");
  });

  it("24 y 25: ¡Feliz Navidad!", () => {
    expect(temporadaActiva(bogota("2026-12-24T00:00:00"))).toBe("nochebuena");
    expect(temporadaActiva(bogota("2026-12-25T23:59:59"))).toBe("nochebuena");
  });

  it("del 26 al 30 no hay nada", () => {
    expect(temporadaActiva(bogota("2026-12-26T00:00:00"))).toBeNull();
    expect(temporadaActiva(bogota("2026-12-30T23:59:59"))).toBeNull();
  });

  it("31 de diciembre y 1 de enero: ¡Feliz 2027!, y el 2 ya no", () => {
    expect(temporadaActiva(bogota("2026-12-31T00:00:00"))).toBe("ano_nuevo");
    expect(temporadaActiva(bogota("2027-01-01T23:59:59"))).toBe("ano_nuevo");
    expect(temporadaActiva(bogota("2027-01-02T00:00:00"))).toBeNull();
  });
});

describe("Ofertas: del 15 al 17 de octubre de 2026", () => {
  it("el 14 todavía no, del 15 al 17 sí, y el 18 ya no", () => {
    expect(temporadaActiva(bogota("2026-10-14T23:59:59"))).toBeNull();
    expect(temporadaActiva(bogota("2026-10-15T00:00:00"))).toBe("ofertas");
    expect(temporadaActiva(bogota("2026-10-16T12:00:00"))).toBe("ofertas");
    expect(temporadaActiva(bogota("2026-10-17T23:59:59"))).toBe("ofertas");
    expect(temporadaActiva(bogota("2026-10-18T00:00:00"))).toBeNull();
  });
});

describe("entre temporadas y otros años", () => {
  it("el resto del año no hay etiqueta", () => {
    expect(temporadaActiva(bogota("2026-11-15T10:00:00"))).toBeNull();
    expect(temporadaActiva(bogota("2026-06-10T10:00:00"))).toBeNull();
  });

  it("no se activa en otros años", () => {
    expect(temporadaActiva(bogota("2027-10-30T12:00:00"))).toBeNull();
    expect(temporadaActiva(bogota("2027-12-20T12:00:00"))).toBeNull();
  });

  it("usa la fecha de Bogotá aunque el servidor ya esté en el día siguiente en UTC", () => {
    // 25 de diciembre 21:00 en Bogotá ya es 26 de diciembre 02:00 UTC: sigue la Nochebuena.
    expect(temporadaActiva(Date.UTC(2026, 11, 26, 2, 0, 0))).toBe("nochebuena");
    // 6 de diciembre 22:00 en Bogotá ya es 7 de diciembre 03:00 UTC: todavía no son las velitas.
    expect(temporadaActiva(Date.UTC(2026, 11, 7, 3, 0, 0))).toBe("diciembre");
  });
});

describe("Santos Inocentes: solo el 28 de diciembre de 2026 (hora de Bogotá)", () => {
  it("el 27 a las 23:59 no, el 28 todo el día sí, el 29 no", () => {
    expect(esDiaDeInocentes(bogota("2026-12-27T23:59:59"))).toBe(false);
    expect(esDiaDeInocentes(bogota("2026-12-28T00:00:00"))).toBe(true);
    expect(esDiaDeInocentes(bogota("2026-12-28T23:59:59"))).toBe(true);
    expect(esDiaDeInocentes(bogota("2026-12-29T00:00:00"))).toBe(false);
  });

  it("no se repite otro año", () => {
    expect(esDiaDeInocentes(bogota("2027-12-28T12:00:00"))).toBe(false);
  });
});
