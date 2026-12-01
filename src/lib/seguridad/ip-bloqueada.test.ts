import { describe, expect, it } from "vitest";
import { esIpInterna, esIpValida, estaBloqueada, ipDelVisitante } from "@/lib/seguridad/ip-bloqueada";

describe("IPs bloqueadas", () => {
  it("nunca bloquea la red interna del servidor", () => {
    expect(esIpInterna("172.18.0.1")).toBe(true);
    expect(esIpInterna("127.0.0.1")).toBe(true);
    expect(esIpInterna("152.201.98.195")).toBe(false);
  });

  it("usa X-Real-IP y no X-Forwarded-For (que el navegador puede inventar)", () => {
    const h = new Headers({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "152.201.98.195" });
    expect(ipDelVisitante(h)).toBe("152.201.98.195");
    expect(ipDelVisitante(new Headers({ "x-forwarded-for": "1.1.1.1" }))).toBeNull();
  });

  it("consulta la base una vez y luego usa el cache", async () => {
    let llamadas = 0;
    const consultar = async () => { llamadas++; return true; };
    expect(await estaBloqueada("181.234.205.96", consultar)).toBe(true);
    expect(await estaBloqueada("181.234.205.96", consultar)).toBe(true);
    expect(llamadas).toBe(1);
  });

  it("si la base falla, deja pasar", async () => {
    expect(await estaBloqueada("8.8.4.4", async () => { throw new Error("caida"); })).toBe(false);
  });

  it("valida IPs del formulario", () => {
    expect(esIpValida("186.119.107.153")).toBe(true);
    expect(esIpValida("2800:484:1234::1")).toBe(true);
    expect(esIpValida("hola")).toBe(false);
    expect(esIpValida("300.1.1.1")).toBe(false);
  });
});
