import { beforeEach, describe, expect, it, vi } from "vitest";

const mundo = vi.hoisted(() => ({
  tablas: {} as Record<string, Record<string, unknown>[]>,
  inserts: [] as Record<string, unknown>[],
  enviar: vi.fn(),
}));

function cliente() {
  return {
    from(tabla: string) {
      let filas = [...(mundo.tablas[tabla] ?? [])];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "order", "limit", "lt", "delete"]) q[m] = () => q;
      q.eq = (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] === v)), q);
      q.neq = (c: string, v: unknown) => ((filas = filas.filter((f) => f[c] !== v)), q);
      q.insert = (f: Record<string, unknown>) => (mundo.inserts.push({ tabla, ...f }), (filas = [{ id: "p1" }]), q);
      q.maybeSingle = async () => ({ data: filas[0] ?? null, error: null });
      q.single = q.maybeSingle;
      q.then = (ok: (v: unknown) => void) => ok({ data: filas, error: null });
      return q;
    },
  };
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: cliente }));
vi.mock("@/lib/auth/with-workspace", () => ({ requireWorkspace: async () => ({ supabase: cliente(), workspaceId: "w1" }) }));
vi.mock("@/lib/entitlements", () => ({ getEnabledModuleKeys: async () => ["templates"] }));
vi.mock("@/lib/whatsapp/graph", () => ({ sendTemplateMessage: mundo.enviar }));

import { estadoDePrueba, probarPlantilla } from "@/app/actions/probar-plantilla";
import { datosDeEjemplo, parametrosDePrueba } from "./prueba-plantilla";

const base = {
  id: "t1", workspace_id: "w1", waba_id: "A", status: "APPROVED", category: "MARKETING", meta_template_name: "promo", language: "es",
  body_text: "Hola {{1}}, tu cita es el {{2}}", variable_count: 2, variables_origen: null, header_format: null, header_media_url: null, buttons: null,
};
const prueba = (extra = {}) => probarPlantilla({ templateId: "t1", numero: "300 123 4567", datos: ["Ana", "lunes"], ...extra });

beforeEach(() => {
  mundo.inserts = [];
  mundo.enviar.mockReset().mockResolvedValue({ messages: [{ id: "wamid.1" }] });
  mundo.tablas = {
    workspaces: [{ id: "w1", status: "active" }],
    templates: [{ ...base }],
    whatsapp_accounts: [
      { id: "lB", workspace_id: "w1", waba_id: "B", status: "active", phone_number_id: "pB", access_token: "x" },
      { id: "lA", workspace_id: "w1", waba_id: "A", status: "active", phone_number_id: "pA", access_token: "x" },
    ],
    contacts: [],
    plantillas_pruebas: [],
  };
});

describe("datos de la prueba", () => {
  it("propone el ejemplo aprobado y rellena lo que falte", () => {
    expect(datosDeEjemplo({ ...base, variables_origen: [{ origen: "nombre" }, { origen: "variable2", ejemplo: "15 de mayo" }] })).toEqual(["Carlos", "15 de mayo"]);
    expect(datosDeEjemplo(base)).toEqual(["Carlos", "Dato 2"]);
  });
  it("limpia los datos, arma el botón en su posición y no manda variables si no hay", () => {
    const buttons = [{ type: "QUICK_REPLY" as const, text: "Sí" }, { type: "URL" as const, text: "Ver", url: "https://a.co/{{1}}" }];
    expect(parametrosDePrueba({ body_text: "Hola", buttons }, [], " ana\n1 ")).toEqual({ bodyParams: undefined, buttonUrlParam: { index: 1, value: "ana 1" } });
    expect(parametrosDePrueba({ body_text: "Hola", buttons }, [], "")).toHaveProperty("error");
  });
});

describe("probar plantilla", () => {
  it("la manda por la línea de la plantilla, al número con código de país, y la anota", async () => {
    expect(await prueba()).toEqual({ pruebaId: "p1", numero: "573001234567" });
    expect(mundo.enviar).toHaveBeenCalledExactlyOnceWith("pA", "x", "573001234567", "promo", "es", ["Ana", "lunes"], undefined, undefined);
    expect(mundo.inserts).toEqual([{ tabla: "plantillas_pruebas", workspace_id: "w1", wa_message_id: "wamid.1" }]);
  });
  it("lleva la imagen del encabezado", async () => {
    Object.assign(mundo.tablas.templates[0], { header_format: "IMAGE", header_media_url: "https://a.co/i.png" });
    await prueba();
    expect(mundo.enviar.mock.calls[0][6]).toEqual({ type: "image", link: "https://a.co/i.png" });
  });
  it.each([
    ["número inválido", () => {}, { numero: "123" }],
    ["variable vacía", () => {}, { datos: ["Ana", " "] }],
    ["línea de otra cuenta", () => {}, { lineaId: "lB" }],
    ["sin aprobar", () => Object.assign(mundo.tablas.templates[0], { status: "PENDING" }), {}],
    ["de otro espacio", () => Object.assign(mundo.tablas.templates[0], { workspace_id: "w2" }), {}],
    ["sin archivo de encabezado", () => Object.assign(mundo.tablas.templates[0], { header_format: "VIDEO" }), {}],
    ["cuenta pausada", () => Object.assign(mundo.tablas.workspaces[0], { status: "past_due" }), {}],
    ["contacto bloqueado", () => mundo.tablas.contacts.push({ workspace_id: "w1", wa_id: "573001234567", bloqueado_el: "2026-01-01" }), {}],
    ["no quiere marketing", () => mundo.tablas.contacts.push({ workspace_id: "w1", wa_id: "573001234567", marketing_opt_out_at: "2026-01-01" }), {}],
  ])("no envía: %s", async (_n, preparar, extra) => {
    preparar();
    expect(await prueba(extra)).toHaveProperty("error");
    expect(mundo.enviar).not.toHaveBeenCalled();
  });
  it("muestra el error de Meta y no anota nada", async () => {
    mundo.enviar.mockRejectedValue(new Error("Configura el pago"));
    expect(await prueba()).toEqual({ error: "Configura el pago" });
    expect(mundo.inserts).toEqual([]);
  });
  it("solo deja ver el estado de las pruebas propias", async () => {
    mundo.tablas.plantillas_pruebas = [{ id: "a", workspace_id: "w1", status: "failed", error_detail: "x" }, { id: "b", workspace_id: "w2", status: "read" }];
    expect(await estadoDePrueba("a")).toEqual({ estado: "failed", detalle: "x" });
    expect(await estadoDePrueba("b")).toBeNull();
  });
});
