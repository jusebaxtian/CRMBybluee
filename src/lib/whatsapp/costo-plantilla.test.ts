import { describe, expect, it } from "vitest";
import { costoEstimadoCop } from "@/lib/whatsapp/costo-plantilla";

describe("costoEstimadoCop", () => {
  it("multiplica la tarifa de la categoria por los contactos", () => {
    expect(costoEstimadoCop("MARKETING", 500)).toBe(23000);
    expect(costoEstimadoCop("UTILITY", 100)).toBe(300);
  });
  it("devuelve null si no se conoce la categoria", () => {
    expect(costoEstimadoCop(null, 10)).toBeNull();
    expect(costoEstimadoCop("OTRA", 10)).toBeNull();
  });
  it("con cero contactos cuesta cero", () => {
    expect(costoEstimadoCop("MARKETING", 0)).toBe(0);
  });
});
