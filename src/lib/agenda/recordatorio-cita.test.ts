import { beforeEach, describe, expect, it, vi } from "vitest";
import { bogotaAIso } from "@/lib/agenda/tiempo";

type Fila = Record<string, unknown>;
const b = (local: string) => bogotaAIso(local)!;
const mundo = vi.hoisted(() => ({ tablas: {} as Record<string, Record<string, unknown>[]> }));
const wa = vi.hoisted(() => ({
  sendInteractiveButtonsMessage: vi.fn(),
  sendTemplateMessage: vi.fn(),
  sendTextMessage: vi.fn(),
  sendInteractiveListMessage: vi.fn(),
}));
const google = vi.hoisted(() => ({ rangosOcupados: vi.fn(), crearEvento: vi.fn(), actualizarEvento: vi.fn(), borrarEvento: vi.fn() }));

/** Base minima en memoria con los filtros que usa el modulo. */
const cliente = vi.hoisted(() => ({
  from(tabla: string) {
    let filas = (mundo.tablas[tabla] ??= []);
    let cambio: Record<string, unknown> | null = null;
    const filtrar = (f: (x: Record<string, unknown>) => boolean) => ((filas = filas.filter(f)), q);
    const listo = () => {
      if (cambio) filas.forEach((f) => Object.assign(f, cambio));
      return filas.map((f) => ({ ...f }));
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      limit: () => q,
      eq: (k: string, v: unknown) => filtrar((f) => f[k] === v),
      in: (k: string, v: unknown[]) => filtrar((f) => v.includes(f[k])),
      is: (k: string, v: unknown) => filtrar((f) => (f[k] ?? null) === v),
      not: (k: string) => filtrar((f) => (f[k] ?? null) !== null),
      gt: (k: string, v: string) => filtrar((f) => (f[k] as string) > v),
      lt: (k: string, v: string) => filtrar((f) => (f[k] as string) < v),
      lte: (k: string, v: string) => filtrar((f) => (f[k] as string) <= v),
      update: (c: Record<string, unknown>) => ((cambio = c), q),
      insert: (n: Record<string, unknown> | Record<string, unknown>[]) => (mundo.tablas[tabla].push(...[n].flat()), q),
      maybeSingle: async () => ({ data: listo()[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: listo(), error: null }).then(ok),
    };
    return q;
  },
  async rpc(_: string, p: Record<string, unknown>) {
    const c = mundo.tablas.agenda_eventos.find((x) => x.id === p.p_cita)!;
    Object.assign(c, { inicio: p.p_inicio, fin: p.p_fin });
    return { data: c.id, error: null };
  },
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => cliente }));
vi.mock("@/lib/whatsapp/graph", async (o) => ({ ...(await o<object>()), ...wa }));
vi.mock("@/lib/whatsapp/account", () => ({ resolveSendAccount: async () => ({ id: "linea", phone_number_id: "pn", access_token: "tk" }) }));
vi.mock("@/lib/push/send", () => ({ sendPushToUsers: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getEnabledModuleKeys: async () => ["google_calendar"] }));
vi.mock("@/lib/agenda/calendario-del-equipo", () => ({ duenoDelEspacio: async () => "dueno" }));
vi.mock("@/lib/integraciones/google/calendario", async (o) => ({ ...(await o<object>()), ...google }));
vi.mock("@/lib/integraciones/google/acceso", () => ({ conexionDelUsuario: async () => ({ id: "g1" }), accesoDeConexion: async () => ({ token: "t" }) }));

import { idsDeBotones, leerBoton, partesDelTitulo, recordarCitasAClientes, responderRecordatorio, textoDeRecordatorio, tocaRecordar } from "@/lib/agenda/recordatorio-cita";
import { CONFIG_INICIAL, ajustarOrden, idDeFila, leerConfig, leerFila, notaParaLaIa, seccionDeCitas, textoDeFilaElegida } from "@/lib/agenda/citas-ia";
import { PLANTILLA_RECORDATORIO } from "@/lib/agenda/plantillas-cita";
import { cuantasVariables } from "@/lib/contactos/variables";
import { rellenarPlantilla } from "@/lib/ai/seguimientos";

const cita = (p: Fila = {}): Fila => ({
  id: "x1", workspace_id: "w1", conexion_id: "g1", contact_id: "c1", conversation_id: "conv", titulo: "Valoración · Ana Pérez",
  inicio: b("2026-12-21T15:00"), fin: b("2026-12-21T15:30"), hora_fijada_el: b("2026-12-18T10:00"), estado: "confirmado", origen: "ia",
  google_event_id: "gx1", meet_url: null, recordatorio_cliente_el: null, confirmada_el: null,
  conversations: { whatsapp_account_id: "linea" }, contacts: { name: "anita 🌸", wa_id: "573001112233", bloqueado_el: null }, ...p,
});
const agente = (config: Fila = {}, p: Fila = {}): Fila => ({
  workspace_id: "w1", whatsapp_account_id: "linea", agent_name: "Camila", is_active: true, agenda_activa: true,
  agenda_config: { ...CONFIG_INICIAL, lugar: "Calle 10", ...config }, ...p,
});
function montar(d: { citas?: Fila[]; agentes?: Fila[]; escribio?: string; plantilla?: string | null }) {
  mundo.tablas = {
    agenda_eventos: d.citas ?? [cita()],
    ai_agents: d.agentes ?? [agente()],
    messages: d.escribio ? [{ conversation_id: "conv", direction: "in", created_at: d.escribio }] : [],
    templates: d.plantilla ? [{ workspace_id: "w1", waba_id: "waba", language: "es", meta_template_name: PLANTILLA_RECORDATORIO.name, status: d.plantilla, body_text: PLANTILLA_RECORDATORIO.body }] : [],
    whatsapp_accounts: [{ id: "linea", waba_id: "waba" }],
    workspaces: [{ id: "w1", name: "Clínica Sonrisas" }],
    workspace_members: [{ workspace_id: "w1", user_id: "dueno", role: "owner" }],
    conversations: [{ id: "conv", whatsapp_account_id: "linea", assigned_agent_id: null }],
    contacts: [{ id: "c1", name: "Ana", wa_id: "573001112233" }],
    notifications: [],
  };
}
const a = (local: string) => vi.setSystemTime(new Date(b(local)));
const enviados = () => wa.sendInteractiveButtonsMessage.mock.calls.length + wa.sendTemplateMessage.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  a("2026-12-21T14:00");
  for (const f of Object.values(wa)) f.mockResolvedValue({ messages: [{ id: "wamid" }] });
  google.rangosOcupados.mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("cuándo sale", () => {
  it("una hora antes por defecto, ni un minuto antes, y una sola vez", async () => {
    montar({ escribio: b("2026-12-21T09:00") });
    a("2026-12-21T13:59");
    await recordarCitasAClientes();
    expect(enviados()).toBe(0);
    a("2026-12-21T14:00");
    await recordarCitasAClientes();
    await recordarCitasAClientes();
    expect(enviados()).toBe(1);
  });

  it("respeta el tiempo que eligió el dueño", async () => {
    montar({ agentes: [agente({ recordatorioMin: 1440 })], escribio: b("2026-12-20T14:00") });
    a("2026-12-20T14:59");
    await recordarCitasAClientes();
    expect(enviados()).toBe(0);
    a("2026-12-20T15:00");
    await recordarCitasAClientes();
    expect(enviados()).toBe(1);
  });

  it.each([
    ["sin cita", { citas: [] }],
    ["cita cancelada", { citas: [cita({ estado: "cancelado" })] }],
    ["cita agendada por una persona", { citas: [cita({ origen: "crm" })] }],
    ["cita que ya pasó", { citas: [cita({ inicio: b("2026-12-21T13:30") })] }],
    ["recordatorio apagado", { agentes: [agente({ recordatorioMin: 0 })] }],
    ["agente apagado", { agentes: [agente({}, { is_active: false })] }],
    ["citas apagadas en esa línea, aunque el agente general las tenga", { agentes: [agente({}, { agenda_activa: false }), agente({}, { whatsapp_account_id: null })] }],
    ["contacto bloqueado", { citas: [cita({ contacts: { name: "Ana", wa_id: "57300", bloqueado_el: b("2026-12-19T10:00") } })] }],
    ["recién agendada", { citas: [cita({ hora_fijada_el: b("2026-12-21T13:50") })] }],
  ])("no sale: %s", async (_, d) => {
    montar({ escribio: b("2026-12-21T09:00"), ...(d as object) });
    await recordarCitasAClientes();
    expect(enviados()).toBe(0);
    expect(mundo.tablas.notifications).toHaveLength(0);
  });

  it("si el servidor estuvo caído sale tarde, pero no cuando ya está empezando", () => {
    const d = { inicio: b("2026-12-21T15:00"), fijada: b("2026-12-18T10:00"), minutos: 60 };
    expect(tocaRecordar({ ...d, ahoraMs: Date.parse(b("2026-12-21T14:40")) })).toBe("enviar");
    expect(tocaRecordar({ ...d, ahoraMs: Date.parse(b("2026-12-21T14:59")) })).toBe("omitir");
  });
});

describe("cómo sale", () => {
  it("con la ventana abierta: texto con los tres botones y queda en el chat", async () => {
    montar({ escribio: b("2026-12-21T09:00") });
    await recordarCitasAClientes();
    const [, , para, texto, botones] = wa.sendInteractiveButtonsMessage.mock.calls[0];
    expect(para).toBe("573001112233");
    expect(texto).toMatch(/^⏰ Hola Ana, te recordamos tu cita:\n\n\*Valoración\*\n🗓️ .*21 de diciembre.*3:00.*\n📍 Calle 10\n\n¿Nos confirmas/);
    expect(botones.map((x: { title: string }) => x.title)).toEqual(["Confirmar asistencia", "Cambiar la cita", "Cancelar la cita"]);
    expect(mundo.tablas.messages.at(-1)).toMatchObject({ body: texto, origen: "agenda", direction: "out" });
  });

  it("con la ventana cerrada: plantilla aprobada, con sus datos y botones", async () => {
    montar({ escribio: b("2026-12-19T09:00"), plantilla: "APPROVED" });
    await recordarCitasAClientes();
    expect(wa.sendInteractiveButtonsMessage).not.toHaveBeenCalled();
    const args = wa.sendTemplateMessage.mock.calls[0];
    expect(args[3]).toBe(PLANTILLA_RECORDATORIO.name);
    expect(args[5]).toHaveLength(5);
    expect(args[5].slice(0, 3)).toEqual(["Ana", "Clínica Sonrisas", "Valoración"]);
    expect(args[5][4]).toBe("Calle 10");
    expect(args[8]).toEqual(idsDeBotones("x1"));
  });

  it("plantilla sin aprobar: espera y, a mitad de tiempo, avisa al equipo una vez", async () => {
    montar({ plantilla: "PENDING" });
    await recordarCitasAClientes();
    expect(mundo.tablas.notifications).toHaveLength(0);
    a("2026-12-21T14:31");
    await recordarCitasAClientes();
    await recordarCitasAClientes();
    expect(enviados()).toBe(0);
    expect(mundo.tablas.notifications).toHaveLength(1);
  });

  it("no usa una plantilla propia del cliente que se llame parecido", async () => {
    montar({});
    mundo.tablas.templates.push({ workspace_id: "w1", waba_id: "waba", language: "es", meta_template_name: "recordatorio_cita", status: "APPROVED", body_text: "Hola {{1}}" });
    await recordarCitasAClientes();
    expect(enviados()).toBe(0);
  });

  it("si WhatsApp lo rechaza, avisa al equipo y no insiste; las demás citas salen", async () => {
    montar({ citas: [cita(), cita({ id: "x2" })], escribio: b("2026-12-21T09:00") });
    wa.sendInteractiveButtonsMessage.mockRejectedValueOnce(new Error("131026"));
    await recordarCitasAClientes();
    await recordarCitasAClientes();
    expect(wa.sendInteractiveButtonsMessage).toHaveBeenCalledTimes(2);
    expect(mundo.tablas.notifications).toHaveLength(1);
  });

  it("los botones caben en WhatsApp y la plantilla cumple las reglas de Meta", () => {
    for (const t of PLANTILLA_RECORDATORIO.rapidos!) expect(t.length).toBeLessThanOrEqual(20);
    expect(cuantasVariables(PLANTILLA_RECORDATORIO.body)).toBe(PLANTILLA_RECORDATORIO.ejemplos.length);
    expect(PLANTILLA_RECORDATORIO.body).not.toMatch(/^\{\{|\}\}$|bybluee/i);
  });

  it("usa el nombre con el que agendó, no el apodo ni el número", () => {
    expect(partesDelTitulo("Valoración · Ana Pérez", "anita")).toEqual({ servicio: "Valoración", nombre: "Ana" });
    expect(partesDelTitulo("Valoración · 573001112233", null)).toEqual({ servicio: "Valoración", nombre: null });
    expect(textoDeRecordatorio({ nombre: null, servicio: "X", inicioIso: b("2026-12-21T15:00"), meetUrl: null, lugar: "" })).toMatch(/^⏰ Hola, te recordamos tu cita:/);
  });
});

describe("lo que responde el cliente", () => {
  const tocar = (accion: "confirmar" | "cambiar" | "cancelar", citaId = "x1", inicio?: string) =>
    responderRecordatorio(cliente as never, { workspaceId: "w1", conversationId: "conv", contactId: "c1", waId: "573001112233", accion, citaId, inicio });
  const dos = () => [cita(), cita({ id: "x2", inicio: b("2026-12-22T09:00"), fin: b("2026-12-22T09:30"), google_event_id: "gx2" })];

  it("confirma: queda anotado y avisa una sola vez", async () => {
    montar({ citas: dos() });
    await tocar("confirmar");
    await tocar("confirmar");
    expect(mundo.tablas.agenda_eventos[0].confirmada_el).toBeTruthy();
    expect(mundo.tablas.agenda_eventos[1].confirmada_el).toBeNull();
    expect(mundo.tablas.notifications).toHaveLength(1);
    expect(wa.sendTextMessage.mock.calls[0][3]).toMatch(/Gracias por confirmar/);
  });

  it("cancela solo esa cita, aunque tenga varias, y la quita de Google", async () => {
    montar({ citas: dos() });
    await tocar("cancelar", "x2");
    expect(mundo.tablas.agenda_eventos.map((c) => c.estado)).toEqual(["confirmado", "cancelado"]);
    expect(google.borrarEvento).toHaveBeenCalledWith("t", "gx2");
  });

  it("cambia: muestra horarios y, al elegir uno, mueve esa cita en Google", async () => {
    montar({ citas: dos() });
    await tocar("cambiar");
    const filas = wa.sendInteractiveListMessage.mock.calls[0][5] as { id: string }[];
    const elegida = leerFila(filas.at(-1)!.id)!;
    expect(elegida.citaId).toBe("x1");
    await tocar("cambiar", elegida.citaId!, elegida.inicio);
    expect(mundo.tablas.agenda_eventos[0].inicio).toBe(elegida.inicio);
    expect(google.actualizarEvento).toHaveBeenCalledWith("t", "gx1", expect.objectContaining({ inicioIso: elegida.inicio }));
    expect(wa.sendTextMessage.mock.calls.at(-1)![3]).toMatch(/nueva hora/);
  });

  it("un botón viejo, de una cita cancelada, no hace nada", async () => {
    montar({ citas: [cita({ estado: "cancelado" })] });
    await tocar("confirmar");
    expect(wa.sendTextMessage.mock.calls[0][3]).toMatch(/ya no está activa/);
    expect(mundo.tablas.agenda_eventos[0].confirmada_el).toBeNull();
  });

  it("si apagaron las citas después de enviarlo, lo atiende una persona", async () => {
    montar({ agentes: [agente({}, { agenda_activa: false })] });
    await tocar("cambiar");
    expect(mundo.tablas.conversations[0].ai_handoff_requested).toBe(true);
  });
});

describe("piezas", () => {
  it("lee sus botones y solo los suyos", () => {
    expect(idsDeBotones("x1").map(leerBoton)).toEqual(["confirmar", "cambiar", "cancelar"].map((accion) => ({ accion, citaId: "x1" })));
    for (const p of [null, "Confirmar asistencia", "flujo:1", "recordatorio_cita:borrar:x1", "recordatorio_cita:confirmar"]) expect(leerBoton(p)).toBeNull();
  });

  it("las listas de horarios normales siguen igual", () => {
    const h = b("2026-12-21T15:00");
    expect(leerFila(idDeFila(h))).toEqual({ inicio: h, citaId: null });
    expect(textoDeFilaElegida(idDeFila(h, "x1"))).toBe(textoDeFilaElegida(idDeFila(h)));
    expect(leerFila("otra")).toBeNull();
  });

  it("la configuración guardada antes de esto queda en una hora; 0 lo apaga; lo demás va en límites", () => {
    expect(leerConfig({}).recordatorioMin).toBe(60);
    expect(leerConfig({ recordatorioMin: 0 }).recordatorioMin).toBe(0);
    expect(leerConfig({ recordatorioMin: 3 }).recordatorioMin).toBe(10);
    expect(leerConfig({ recordatorioMin: 999999 }).recordatorioMin).toBe(10080);
  });

  it("la IA no recibe el contenido del recordatorio y solo puede confirmar si hay cita", () => {
    const t = textoDeRecordatorio({ nombre: "Ana", servicio: "X", inicioIso: b("2026-12-21T15:00"), meetUrl: null, lugar: "Calle 10" });
    const p = rellenarPlantilla(PLANTILLA_RECORDATORIO.body, ["Ana", "Clínica", "X", "lunes", "Calle 10"]);
    for (const body of [t, p]) expect(notaParaLaIa({ direction: "out", origen: "agenda", body })).toMatch(/se le recordó su cita/);
    expect(seccionDeCitas(CONFIG_INICIAL, Date.now(), true)).toContain('"confirmar"');
    expect(seccionDeCitas(CONFIG_INICIAL, Date.now(), false)).not.toContain('"confirmar"');
    const orden = { accion: "confirmar" as const, dia: "2026-12-21", hora: "15:00", jornada: null, opcion: null, servicio: null, nombre: null, correo: null, datos: null };
    expect(ajustarOrden(orden, { historial: [], oferta: [], tieneCita: false })?.accion).toBe("agendar");
    expect(ajustarOrden(orden, { historial: [], oferta: [], tieneCita: true })?.accion).toBe("confirmar");
  });
});
