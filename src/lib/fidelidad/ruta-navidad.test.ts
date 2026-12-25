import { describe, expect, it } from "vitest";
import { ETAPAS, cuerpoRenderizado, parametrosDe, sumarDias } from "./etapas";
import { RUTA_NAVIDAD, etapasDeNavidad, type CuentaDeNavidad } from "./ruta-navidad";
import { soloLoEncendido, type Decision } from "./envio";
import { pasosDe, siguientePaso, type Avance } from "./primeros-pasos";

const cuenta = (extra: Partial<CuentaDeNavidad> = {}): CuentaDeNavidad => ({
  estado: "active",
  accesoDesactivado: false,
  inicio: "2026-12-24",
  vencimiento: "2027-01-23",
  tieneLinea: false,
  chats: 0,
  ...extra,
});

/** Recorre 90 dias y anota que sale cada dia. */
function calendario(c: CuentaDeNavidad) {
  const salida: string[] = [];
  for (let i = 0; i < 90; i++) {
    const hoy = sumarDias("2026-12-24", i);
    for (const e of etapasDeNavidad(c, hoy)) salida.push(`${hoy} ${e.clave}`);
  }
  return salida;
}

describe("ruta de Navidad", () => {
  it("cuenta que no conecta", () => {
    expect(calendario(cuenta())).toEqual([
      "2026-12-26 nav_inicio",
      "2026-12-28 conectar_2_dias",
      "2026-12-31 conectar_7_dias",
      "2027-01-11 onb_como_vas",
      "2027-01-16 vence_7_dias",
      "2027-01-21 vence_2_dias",
      "2027-01-23 vence_hoy",
    ]);
  });
  it("cuenta que conecta y atiende", () => {
    expect(calendario(cuenta({ tieneLinea: true, chats: 40 }))).toEqual([
      "2026-12-26 nav_inicio",
      "2027-01-02 nav_automatiza",
      "2027-01-07 onb_vender",
      "2027-01-11 onb_como_vas",
      "2027-01-14 nav_resultado",
      "2027-01-16 vence_7_dias",
      "2027-01-21 vence_2_dias",
      "2027-01-23 vence_hoy",
    ]);
  });
  it("con muy pocos chats no manda el resultado", () => {
    expect(calendario(cuenta({ tieneLinea: true, chats: 2 })).some((x) => x.includes("nav_resultado"))).toBe(false);
  });
  it("termina con el plan: vencida o desactivada no recibe nada", () => {
    expect(etapasDeNavidad(cuenta({ estado: "past_due" }), "2027-01-24")).toEqual([]);
    expect(etapasDeNavidad(cuenta({ estado: "past_due" }), "2027-01-11")).toEqual([]);
    expect(etapasDeNavidad(cuenta({ accesoDesactivado: true }), "2026-12-26")).toEqual([]);
    expect(etapasDeNavidad(cuenta({ estado: "past_due" }), "2027-01-23").map((e) => e.clave)).toEqual(["vence_hoy"]);
  });
  it("las variables de cada mensaje cuadran con su texto", () => {
    for (const e of RUTA_NAVIDAD) {
      const p = parametrosDe(e, { saludo: "Ana", negocio: "N", correo: "c", vencimiento: "2027-01-23", hoy: "2027-01-14", resultado: { chats: 9, respuestas: 20 } });
      expect(p).toHaveLength(e.ejemplos.length);
      expect(new Set(e.cuerpo.match(/\{\{\d\}\}/g)).size).toBe(p.length);
      expect(cuerpoRenderizado(e, p)).not.toMatch(/\{\{/);
      expect(e.cuerpo).not.toMatch(/Sebasti/i);
      for (const b of e.botones) expect(b.text.length).toBeLessThanOrEqual(25);
    }
  });
  it("sus etapas propias no se cuelan en el plan general", () => {
    expect(ETAPAS.some((e) => e.clave.startsWith("nav_"))).toBe(false);
  });
});

describe("con el plan general apagado", () => {
  const d = (navidad: boolean): Decision => ({
    workspaceId: navidad ? "n" : "g", negocio: "x", telefono: "1", telefonos: ["1"], etapa: RUTA_NAVIDAD[0], periodo: "2026-12-24", parametros: [], navidad, accion: "enviar",
  });
  it("solo sale la ruta de Navidad", () => {
    expect(soloLoEncendido([d(true), d(false)], { activo: false }).map((x) => x.accion)).toEqual(["enviar", "Plan general apagado"]);
  });
  it("encendido, salen las dos", () => {
    expect(soloLoEncendido([d(true), d(false)], { activo: true }).map((x) => x.accion)).toEqual(["enviar", "enviar"]);
  });
});

const base: Avance = { lineas: 1, ia_activa: false, automatizaciones: 0, chats: 3, respuestas: 0, campanas: 0 };

describe("primeros pasos", () => {
  it("automatizar vale con la IA o con una automatización, y es opcional", () => {
    const hecho = (a: Partial<Avance>) => pasosDe({ ...base, ...a }, true).find((p) => p.clave === "automatizar")!.hecho;
    expect([hecho({}), hecho({ ia_activa: true }), hecho({ automatizaciones: 1 })]).toEqual([false, true, true]);
    expect(siguientePaso(pasosDe(base, true))?.clave).toBe("responder");
    expect(siguientePaso(pasosDe({ ...base, respuestas: 1, campanas: 1 }, true))).toBeUndefined();
  });
  it("se marcan con lo que ya hizo la cuenta", () => {
    const hechos = pasosDe({ ...base, respuestas: 2 }, true).filter((p) => p.hecho).map((p) => p.clave);
    expect(hechos).toEqual(["video", "conectar", "responder"]);
  });
});
