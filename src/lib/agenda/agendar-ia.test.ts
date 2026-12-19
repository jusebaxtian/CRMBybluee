import { beforeEach, describe, expect, it, vi } from "vitest";
import { bogotaAIso, sumarMinutos } from "@/lib/agenda/tiempo";

const google = vi.hoisted(() => ({
  rangosOcupados: vi.fn(),
  crearEvento: vi.fn(),
  actualizarEvento: vi.fn(),
  borrarEvento: vi.fn(),
}));
const conexion = vi.hoisted(() => ({ conexionDelUsuario: vi.fn(), accesoDeConexion: vi.fn() }));

vi.mock("@/lib/integraciones/google/calendario", async (original) => ({ ...(await original<object>()), ...google }));
vi.mock("@/lib/integraciones/google/acceso", () => conexion);
vi.mock("@/lib/agenda/calendario-del-equipo", () => ({ duenoDelEspacio: async () => "dueno" }));
vi.mock("@/lib/push/send", () => ({ sendPushToUsers: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getEnabledModuleKeys: async () => ["google_calendar"] }));

import { ejecutarOrden, type ContextoDeCitas } from "@/lib/agenda/agendar-ia";
import { CONFIG_INICIAL, leerOrden } from "@/lib/agenda/citas-ia";

type Fila = Record<string, unknown>;

/** Base minima: filtra por igualdad y guarda en memoria. La reserva imita a reservar_cita_ia (0207). */
function base(citas: Fila[]) {
  const tablas: Record<string, Fila[]> = {
    agenda_eventos: citas,
    contacts: [{ id: "c1", name: "Ana", wa_id: "573001112233" }],
    workspace_members: [{ workspace_id: "w1", user_id: "dueno", role: "owner" }],
    conversations: [{ id: "conv", assigned_agent_id: null }],
    notifications: [],
  };
  const from = (tabla: string) => {
    let filas = tablas[tabla];
    let cambio: Fila | null = null;
    let borrar = false;
    const listo = () => {
      if (cambio) filas.forEach((f) => Object.assign(f, cambio));
      if (borrar) tablas[tabla].splice(0, tablas[tabla].length, ...tablas[tabla].filter((f) => !filas.includes(f)));
      return filas.map((f) => ({ ...f }));
    };
    const q = {
      select: () => q,
      order: () => q,
      in: () => q,
      eq: (k: string, v: unknown) => ((filas = filas.filter((f) => f[k] === v)), q),
      gt: (k: string, v: string) => ((filas = filas.filter((f) => (f[k] as string) > v)), q),
      lt: (k: string, v: string) => ((filas = filas.filter((f) => (f[k] as string) < v)), q),
      update: (c: Fila) => ((cambio = c), q),
      delete: () => ((borrar = true), q),
      insert: (n: Fila[]) => (tablas[tabla].push(...n), q),
      maybeSingle: async () => ({ data: listo()[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: listo(), error: null }).then(ok),
    };
    return q;
  };
  const rpc = vi.fn(async (_: string, p: Fila) => {
    const choca = citas.some((c) => c.estado === "confirmado" && c.id !== p.p_cita && (c.inicio as string) < (p.p_fin as string) && (c.fin as string) > (p.p_inicio as string));
    if (choca) return { data: null, error: null };
    if (p.p_cita) {
      Object.assign(citas.find((c) => c.id === p.p_cita)!, { inicio: p.p_inicio, fin: p.p_fin });
      return { data: p.p_cita, error: null };
    }
    const id = `cita${citas.length + 1}`;
    citas.push({ id, workspace_id: p.p_workspace, conexion_id: p.p_conexion, contact_id: p.p_contacto, titulo: p.p_titulo, descripcion: p.p_descripcion, inicio: p.p_inicio, fin: p.p_fin, estado: "confirmado", origen: "ia", google_event_id: null, meet_url: null });
    return { data: id, error: null };
  });
  return { cliente: { from, rpc } as never, tablas, rpc };
}

const b = (local: string) => bogotaAIso(local)!;
const ctx = (parte: Partial<ContextoDeCitas> = {}): ContextoDeCitas => ({
  workspaceId: "w1",
  contactId: "c1",
  conversationId: "conv",
  config: { ...CONFIG_INICIAL, lugar: "Calle 10 # 43-20" },
  nombreAgente: "Camila",
  oferta: [],
  ...parte,
});
const orden = (t: string) => {
  const [accion, ...pares] = t.split("|");
  return leerOrden(JSON.stringify({ accion, ...Object.fromEntries(pares.map((p) => p.split("="))) })).orden!;
};
const cita = (parte: Fila = {}): Fila => ({
  id: "x1", workspace_id: "w1", conexion_id: "g1", contact_id: "c1", titulo: "Cita de valoración · Ana", inicio: b("2026-12-21T09:00"), fin: b("2026-12-21T09:30"),
  estado: "confirmado", origen: "ia", google_event_id: "gx1", meet_url: null, ...parte,
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(b("2026-12-18T09:00")) });
  vi.clearAllMocks();
  google.rangosOcupados.mockResolvedValue([]);
  google.crearEvento.mockResolvedValue({ id: "gev", meetUrl: null, enlace: null });
  google.actualizarEvento.mockResolvedValue({ id: "gx1", meetUrl: null, enlace: null });
  google.borrarEvento.mockResolvedValue(undefined);
  conexion.conexionDelUsuario.mockResolvedValue({ id: "g1", estado: "conectado" });
  conexion.accesoDeConexion.mockResolvedValue({ token: "t" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("agendar", () => {
  it("crea la cita en la Agenda y en Google, confirma y avisa", async () => {
    const d = base([]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=15:00|nombre=Ana Pérez|datos=dolor de muela"));
    expect(r.pasarAHumano).toBeUndefined();
    expect(r.mensajes[0].texto).toMatch(/✅ ¡Listo, Ana![^\n]*\n\n\*Cita de valoración\*\n.*21 de diciembre.*3:00.*\n📍 Calle 10/);
    expect(d.tablas.agenda_eventos[0]).toMatchObject({ titulo: "Cita de valoración · Ana Pérez", inicio: b("2026-12-21T15:00"), google_event_id: "gev" });
    expect(google.crearEvento).toHaveBeenCalledOnce();
    expect(google.crearEvento.mock.calls[0][1].descripcion).toContain("dolor de muela");
    expect(d.tablas.notifications).toHaveLength(1);
  });

  it("si Google tiene algo a esa hora, no agenda y ofrece otras de ese día", async () => {
    google.rangosOcupados.mockResolvedValue([{ start: b("2026-12-21T14:30"), end: b("2026-12-21T16:00") }]);
    const d = base([]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=15:00|nombre=Ana Pérez"));
    expect(d.rpc).not.toHaveBeenCalled();
    expect(r.mensajes[0].texto).toMatch(/^Ese horario no está disponible/);
    expect(r.mensajes[0].opciones).not.toContain(b("2026-12-21T15:00"));
    expect(r.mensajes[0].opciones!.every((h) => h.startsWith("2026-12-21"))).toBe(true);
  });

  it("si otro cliente la toma justo antes, ofrece las que siguen libres", async () => {
    const d = base([]);
    d.rpc.mockResolvedValueOnce({ data: null, error: null });
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=15:00|nombre=Ana Pérez"));
    expect(r.mensajes[0].texto).toMatch(/se acaba de ocupar/);
    expect(google.crearEvento).not.toHaveBeenCalled();
  });

  it("no agenda fuera del horario, en festivo ni en el pasado", async () => {
    for (const t of ["dia=2026-12-21|hora=20:00", "dia=2026-12-25|hora=09:00", "dia=2026-12-18|hora=08:00", "dia=2027-06-01|hora=09:00"]) {
      const d = base([]);
      await ejecutarOrden(d.cliente, ctx(), orden(`agendar|${t}`));
      expect(d.rpc, t).not.toHaveBeenCalled();
    }
  });

  it("si Google falla, no queda una cita a medias y pasa a una persona", async () => {
    google.crearEvento.mockRejectedValue(new Error("500"));
    const d = base([]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=15:00|nombre=Ana Pérez"));
    expect(d.tablas.agenda_eventos).toHaveLength(0);
    expect(r.pasarAHumano).toMatch(/Google Calendar no guardó/);
    expect(r.mensajes[0].texto).not.toMatch(/✅/);
  });

  it("sin Google conectado pasa a una persona, sin decirle el problema al cliente", async () => {
    conexion.conexionDelUsuario.mockResolvedValue(null);
    const r = await ejecutarOrden(base([]).cliente, ctx(), orden("horarios"));
    expect(r.pasarAHumano).toMatch(/Google Calendar/);
    expect(r.mensajes[0].texto).not.toMatch(/Google/);
  });

  it("la misma cita pedida dos veces no se duplica", async () => {
    const d = base([cita()]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=09:00"));
    expect(d.rpc).not.toHaveBeenCalled();
    expect(r.mensajes[0].texto).toMatch(/Ya tienes tu cita/);
  });

  it("en la prueba muestra lo mismo pero no reserva ni crea nada", async () => {
    const d = base([]);
    const r = await ejecutarOrden(d.cliente, ctx({ contactId: null, conversationId: null, simular: true }), orden("agendar|dia=2026-12-21|hora=15:00|nombre=Ana"));
    expect(r.mensajes[0].texto).toMatch(/quedó agendada/);
    expect(d.rpc).not.toHaveBeenCalled();
    expect(google.crearEvento).not.toHaveBeenCalled();
  });
});

describe("antes de reservar", () => {
  it("sin nombre no reserva: confirma que está libre y lo pide", async () => {
    const d = base([]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("agendar|dia=2026-12-21|hora=15:00"));
    expect(d.rpc).not.toHaveBeenCalled();
    expect(r.mensajes[0].texto).toMatch(/nombre completo/);
  });
  it("con la cita hecha, un «gracias» mal entendido no vuelve a ofrecer horarios", async () => {
    const r = await ejecutarOrden(base([cita()]).cliente, ctx(), orden("agendar|nombre=Ana"));
    expect(r.mensajes[0].texto).toMatch(/^Ya tienes tu cita/);
    expect(r.mensajes[0].opciones).toBeUndefined();
  });
});

describe("cambiar y cancelar", () => {
  it("mueve su cita en la Agenda y en Google", async () => {
    const d = base([cita()]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("cambiar|dia=2026-12-22|hora=10:00"));
    expect(r.mensajes[0].texto).toMatch(/nueva hora/);
    expect(d.tablas.agenda_eventos[0]).toMatchObject({ inicio: b("2026-12-22T10:00"), fin: sumarMinutos(b("2026-12-22T10:00"), 30) });
    expect(google.actualizarEvento).toHaveBeenCalledWith("t", "gx1", expect.objectContaining({ inicioIso: b("2026-12-22T10:00") }));
  });
  it("si Google no acepta el cambio, la cita vuelve a su hora", async () => {
    google.actualizarEvento.mockRejectedValue(new Error("500"));
    const d = base([cita()]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("cambiar|dia=2026-12-22|hora=10:00"));
    expect(d.tablas.agenda_eventos[0].inicio).toBe(b("2026-12-21T09:00"));
    expect(r.pasarAHumano).toBeTruthy();
  });
  it("cancela la suya y la quita de Google", async () => {
    const d = base([cita()]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("cancelar"));
    expect(google.borrarEvento).toHaveBeenCalledWith("t", "gx1");
    expect(d.tablas.agenda_eventos[0].estado).toBe("cancelado");
    expect(r.mensajes[0].texto).toMatch(/cancelé tu cita/);
  });
  it("no toca la cita de otro cliente ni una que agendó una persona", async () => {
    const d = base([cita({ contact_id: "c2" }), cita({ id: "x2", origen: "crm" })]);
    const r = await ejecutarOrden(d.cliente, ctx(), orden("cancelar"));
    expect(google.borrarEvento).not.toHaveBeenCalled();
    expect(r.mensajes[0].texto).toMatch(/No veo una cita/);
  });
  it("con varias citas lo pasa a una persona", async () => {
    const d = base([cita(), cita({ id: "x2", inicio: b("2026-12-22T09:00"), fin: b("2026-12-22T09:30") })]);
    expect((await ejecutarOrden(d.cliente, ctx(), orden("cancelar"))).pasarAHumano).toMatch(/varias/);
    expect(google.borrarEvento).not.toHaveBeenCalled();
  });
});
