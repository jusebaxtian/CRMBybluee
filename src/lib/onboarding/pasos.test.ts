import { describe, expect, it } from "vitest";
import { PASOS_ONBOARDING, cuerpoConNombre, diasEnOnboarding, estadoOnboarding } from "./pasos";

const pago = new Date("2026-12-09T20:00:00-05:00");
const enDias = (n: number) => new Date(pago.getTime() + n * 86_400_000);

describe("onboarding", () => {
  it("cuenta días de calendario de Bogotá", () => {
    expect(diasEnOnboarding(pago, pago)).toBe(0);
    // 23:30 del mismo día en Bogotá sigue siendo el día 0 aunque en UTC ya sea otro día.
    expect(diasEnOnboarding(pago, new Date("2026-12-09T23:30:00-05:00"))).toBe(0);
    expect(diasEnOnboarding(pago, new Date("2026-12-10T08:00:00-05:00"))).toBe(1);
  });

  it("el día que paga le toca la ruta de arranque", () => {
    const e = estadoOnboarding(pago, pago, false);
    expect(e.siguiente?.paso.clave).toBe("ruta");
    expect(e.siguiente?.enDias).toBe(0);
  });

  it("salta el paso de conexión si ya tiene línea", () => {
    expect(estadoOnboarding(pago, enDias(1), false).siguiente?.paso.clave).toBe("conectar");
    const conLinea = estadoOnboarding(pago, enDias(1), true);
    expect(conLinea.siguiente?.paso.clave).toBe("agente_ia");
    expect(conLinea.siguiente?.enDias).toBe(2);
  });

  it("termina después del último paso", () => {
    const e = estadoOnboarding(pago, enDias(22), false);
    expect(e.siguiente).toBeNull();
    expect(e.hechos).toBe(PASOS_ONBOARDING.length);
  });

  it("los días van en orden, sin repetirse, y todo paso lleva nombre y botón", () => {
    const dias = PASOS_ONBOARDING.map((p) => p.dia);
    expect([...dias].sort((a, b) => a - b)).toEqual(dias);
    expect(new Set(dias).size).toBe(dias.length);
    for (const p of PASOS_ONBOARDING) {
      expect(p.cuerpo).toContain("{{1}}");
      expect(p.botones.length).toBeGreaterThan(0);
      expect(p.botones.length).toBeLessThanOrEqual(3);
      expect(p.cuerpo).not.toMatch(/\$\s?\d/);
    }
    expect(cuerpoConNombre(PASOS_ONBOARDING[0], "Ana")).toContain("¡Ana, bienvenido");
  });
});
