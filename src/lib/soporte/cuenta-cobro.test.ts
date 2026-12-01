import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { cobradorDelServidor, fechaCorta, generarCuentaDeCobro, montoDelModelo, numeroDeCuentaDeCobro } from "@/lib/soporte/cuenta-cobro";

describe("cuenta de cobro", () => {
  it("numero: año del pago + consecutivo", () => {
    expect(numeroDeCuentaDeCobro(new Date("2026-09-30T15:00:00Z"), "SC-000001")).toBe("2026-001");
    expect(numeroDeCuentaDeCobro(new Date("2026-12-01T15:00:00Z"), "SC-000245")).toBe("2026-245");
    // 1 de enero 02:00 UTC todavia es 31 de diciembre en Bogota.
    expect(numeroDeCuentaDeCobro(new Date("2027-01-01T02:00:00Z"), "SC-000300")).toBe("2026-300");
  });

  it("fecha y monto como el modelo", () => {
    expect(fechaCorta(new Date("2026-09-30T15:00:00Z"))).toMatch(/^30 de sept?\.? de 2026$/);
    expect(montoDelModelo(21_276_596)).toBe("$ 212.765,96");
    expect(montoDelModelo(8_900_000)).toBe("$ 89.000");
  });

  it("el cobrador sale del servidor y exige los tres datos", () => {
    expect(cobradorDelServidor({})).toBeNull();
    expect(cobradorDelServidor({ CUENTA_COBRO_NOMBRE: "A", CUENTA_COBRO_CEDULA: "1" })).toBeNull();
    expect(cobradorDelServidor({ CUENTA_COBRO_NOMBRE: "A", CUENTA_COBRO_CEDULA: "1", CUENTA_COBRO_FORMA_PAGO: "X" })).toEqual({ nombre: "A", cedula: "1", formaDePago: "X" });
  });

  it("genera un PDF valido", async () => {
    const pdf = await generarCuentaDeCobro({
      numero: "2026-001",
      fecha: new Date("2026-09-30T15:00:00Z"),
      montoCentavos: 21_276_596,
      moneda: "COP",
      cliente: { nombre: "TECNOTURNOS S. A. S.", documentoTipo: "NIT", documentoNumero: "900367867-9", direccion: "CL 40 4 B 39 P 2" },
      cobrador: { nombre: "Persona de Prueba", cedula: "123456789", formaDePago: "Cuenta de prueba 000" },
    });
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.GUARDAR_PDF) writeFileSync(process.env.GUARDAR_PDF, pdf);
  });
});
