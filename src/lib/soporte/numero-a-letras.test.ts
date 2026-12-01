import { describe, expect, it } from "vitest";
import { enteroEnLetras, pesosEnLetras } from "@/lib/soporte/numero-a-letras";

describe("enteroEnLetras", () => {
  it("números básicos", () => {
    expect(enteroEnLetras(0)).toBe("cero");
    expect(enteroEnLetras(1)).toBe("uno");
    expect(enteroEnLetras(16)).toBe("dieciséis");
    expect(enteroEnLetras(21)).toBe("veintiuno");
    expect(enteroEnLetras(35)).toBe("treinta y cinco");
    expect(enteroEnLetras(100)).toBe("cien");
    expect(enteroEnLetras(101)).toBe("ciento uno");
    expect(enteroEnLetras(999)).toBe("novecientos noventa y nueve");
  });

  it("miles y millones", () => {
    expect(enteroEnLetras(1000)).toBe("mil");
    expect(enteroEnLetras(21000)).toBe("veintiún mil");
    expect(enteroEnLetras(89000)).toBe("ochenta y nueve mil");
    expect(enteroEnLetras(212765)).toBe("doscientos doce mil setecientos sesenta y cinco");
    expect(enteroEnLetras(1_000_000)).toBe("un millón");
    expect(enteroEnLetras(1_529_000)).toBe("un millón quinientos veintinueve mil");
    expect(enteroEnLetras(31_000_000)).toBe("treinta y un millones");
  });
});

describe("pesosEnLetras", () => {
  it("como el modelo", () => {
    expect(pesosEnLetras(21_276_596)).toBe("Doscientos doce mil setecientos sesenta y cinco con noventa y seis céntimos PESOS M/CTE");
  });

  it("valores redondos de los planes", () => {
    expect(pesosEnLetras(8_900_000)).toBe("Ochenta y nueve mil PESOS M/CTE");
    expect(pesosEnLetras(12_000_000)).toBe("Ciento veinte mil PESOS M/CTE");
    expect(pesosEnLetras(80_000_000)).toBe("Ochocientos mil PESOS M/CTE");
    expect(pesosEnLetras(100_000_000)).toBe("Un millón de PESOS M/CTE");
    expect(pesosEnLetras(2_100_000)).toBe("Veintiún mil PESOS M/CTE");
  });
});
