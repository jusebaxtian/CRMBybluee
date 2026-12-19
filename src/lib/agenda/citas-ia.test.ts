import { describe, expect, it } from "vitest";
import {
  CONFIG_INICIAL,
  FORMATO_DE_CITAS,
  afirmacionSinOrden,
  elegirOferta,
  errorDeConfig,
  formatoDeCitas,
  textoConHorarios,
  horariosLibres,
  idDeFila,
  inicioPedido,
  leerConfig,
  leerOrden,
  notaParaLaIa,
  seccionDeCitas,
  servicioDe,
  textoDeConfirmacionIa,
  textoDeFilaElegida,
  textoDeOferta,
  tituloDeFila,
  type ConfigDeAgenda,
} from "@/lib/agenda/citas-ia";
import { esFestivo } from "@/lib/agenda/festivos";
import { bogotaAIso } from "@/lib/agenda/tiempo";

const b = (local: string) => bogotaAIso(local)!;
// Viernes 18 de diciembre de 2026, 9:00 a. m. en Bogota.
const AHORA = Date.parse(b("2026-12-18T09:00"));
const config = (parte: Partial<ConfigDeAgenda> = {}): ConfigDeAgenda => ({ ...CONFIG_INICIAL, ...parte });
const libres = (c: ConfigDeAgenda, ocupados: { start: string; end: string }[] = []) => horariosLibres(c, c.servicios[0], ocupados, AHORA);

/** "agendar|dia=...|hora=..." como el formulario que devuelve la IA. */
const deLaIa = (t: string) => {
  const [accion, ...pares] = t.split("|");
  return leerOrden(JSON.stringify({ accion, ...Object.fromEntries(pares.map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)])) }));
};

describe("festivos", () => {
  it("fijos, trasladados al lunes y los que dependen de Pascua", () => {
    for (const d of ["2026-12-25", "2026-12-08", "2026-01-12", "2026-04-02", "2026-04-03", "2026-05-18", "2026-06-08", "2026-06-15", "2026-11-02", "2027-01-01", "2027-01-11"]) {
      expect(esFestivo(d), d).toBe(true);
    }
    expect(esFestivo("2026-01-06")).toBe(false);
    expect(esFestivo("2026-12-24")).toBe(false);
  });
});

describe("horarios libres", () => {
  it("respeta anticipación, almuerzo, días sin atención y festivos", () => {
    const h = libres(config());
    // 9:00 + 2 horas de anticipacion: el primero de hoy es a las 11:00.
    expect(h[0]).toBe(b("2026-12-18T11:00"));
    expect(h).not.toContain(b("2026-12-18T12:00"));
    expect(h).toContain(b("2026-12-18T17:30"));
    expect(h).not.toContain(b("2026-12-18T18:00"));
    expect(h.some((x) => x.startsWith("2026-12-19") || x.startsWith("2026-12-20"))).toBe(false); // sabado y domingo
    expect(h).not.toContain(b("2026-12-25T08:00"));
    expect(libres(config({ atiendeFestivos: true }))).toContain(b("2026-12-25T08:00"));
  });

  it("no ofrece lo ocupado y respeta el descanso entre citas", () => {
    const ocupado = [{ start: b("2026-12-21T09:00"), end: b("2026-12-21T09:30") }];
    const sin = libres(config(), ocupado);
    expect(sin).not.toContain(b("2026-12-21T09:00"));
    expect(sin).toContain(b("2026-12-21T08:30"));
    expect(sin).toContain(b("2026-12-21T09:30"));
    // Con 10 minutos de descanso: 8:00, 8:40 (termina 9:10, choca), 9:20 (choca), 10:00.
    const con = libres(config({ margenMin: 10 }), ocupado).filter((x) => x >= b("2026-12-21T00:00") && x < b("2026-12-21T12:00"));
    expect(con[0]).toBe(b("2026-12-21T08:00"));
    expect(con[1]).toBe(b("2026-12-21T10:00"));
  });

  it("la cita completa tiene que caber en el horario", () => {
    const c = config({ servicios: [{ nombre: "Limpieza", minutos: 90 }] });
    const lunes = libres(c).filter((x) => x >= b("2026-12-21T00:00") && x < b("2026-12-21T12:00"));
    expect(lunes).toEqual([b("2026-12-21T08:00"), b("2026-12-21T09:30")]);
  });
});

describe("oferta", () => {
  const h = libres(config());
  it("sin día pedido: 3 por día en los 3 primeros días, máximo 10", () => {
    const o = elegirOferta(h, {});
    expect(o.opciones).toHaveLength(9);
    expect(o.exacto).toBe(true);
  });
  it("un día pedido trae solo ese día", () => {
    const o = elegirOferta(h, { dia: "2026-12-22" });
    expect(o.opciones.every((x) => x.startsWith("2026-12-22"))).toBe(true);
    expect(o.opciones).toHaveLength(10);
    expect(new Set(o.opciones).size).toBe(10);
  });
  it("un día sin cupo ofrece los siguientes y avisa", () => {
    const o = elegirOferta(h, { dia: "2026-12-20" });
    expect(o.exacto).toBe(false);
    expect(o.opciones[0]).toBe(b("2026-12-21T08:00"));
  });
  it("filtra por jornada", () => {
    const o = elegirOferta(h, { dia: "2026-12-22", jornada: "tarde" });
    expect(o.opciones[0]).toBe(b("2026-12-22T14:00"));
  });
  it("sin nada libre no ofrece nada", () => {
    expect(elegirOferta([], { dia: "2026-12-22" }).opciones).toEqual([]);
  });
  it("las filas caben en WhatsApp (24 caracteres) y vuelven legibles", () => {
    for (const x of libres(config({ diasAdelante: 60 }))) expect(tituloDeFila(x).length).toBeLessThanOrEqual(24);
    expect(tituloDeFila(b("2026-12-21T15:00"))).toBe("Lun 21 dic 3:00 p. m.");
    expect(textoDeFilaElegida(idDeFila(b("2026-12-21T15:00")))).toMatch(/^Elijo el lunes, 21 de diciembre.*3:00/);
    expect(textoDeFilaElegida("otro")).toBeNull();
    expect(textoDeFilaElegida("cita:basura")).toBeNull();
  });
});

describe("la orden de la IA", () => {
  it("separa el texto de la orden", () => {
    const r = deLaIa("horarios|servicio=Valoración|dia=2026-12-22|jornada=mañana|mensaje=¡Claro! Te muestro los horarios 😊");
    expect(r.texto).toBe("¡Claro! Te muestro los horarios 😊");
    expect(r.orden).toMatchObject({ accion: "horarios", dia: "2026-12-22", jornada: "manana", servicio: "Valoración" });
  });
  it("agendar con hora de 24 horas, también sin el cero", () => {
    const { orden } = deLaIa("agendar|dia=2026-12-22|hora=9:00|nombre=Ana Pérez|correo=ANA@correo.com|datos=dolor de muela");
    expect(orden).toMatchObject({ accion: "agendar", hora: "09:00", nombre: "Ana Pérez", correo: "ana@correo.com", datos: "dolor de muela" });
    expect(inicioPedido(orden!, [])).toBe(b("2026-12-22T09:00"));
  });
  it("descarta datos inválidos y no deja pasar enlaces", () => {
    const { orden } = deLaIa("agendar|dia=el martes|hora=25:00|correo=no-es|nombre=Ana https://malo.com");
    expect(orden).toMatchObject({ dia: null, hora: null, correo: null, nombre: "Ana" });
    expect(inicioPedido(orden!, [])).toBeNull();
  });
  it("por posición o solo por la hora, según la última oferta", () => {
    const oferta = [b("2026-12-21T08:00"), b("2026-12-21T15:00"), b("2026-12-22T08:00")];
    expect(inicioPedido(deLaIa("agendar|opcion=2").orden!, oferta)).toBe(oferta[1]);
    expect(inicioPedido(deLaIa("agendar|opcion=9").orden!, oferta)).toBeNull();
    expect(inicioPedido(deLaIa("agendar|hora=15:00").orden!, oferta)).toBe(oferta[1]);
    expect(inicioPedido(deLaIa("agendar|hora=08:00").orden!, oferta)).toBeNull(); // hay dos a las 8
  });
  it("conversar no es una orden, y pasar a una persona se distingue", () => {
    expect(deLaIa("ninguna|mensaje=Hola")).toEqual({ texto: "Hola", orden: null, aPersona: false });
    expect(deLaIa("pasar_a_persona|mensaje=Ya te paso")).toEqual({ texto: "Ya te paso", orden: null, aPersona: true });
    expect(deLaIa("inventada|mensaje=Hola").orden).toBeNull();
  });
  it("un JSON cortado no le llega al cliente; un texto normal sí", () => {
    expect(leerOrden('{"accion":"agendar","mensaje":"Lis').texto).toBe("");
    expect(leerOrden("Hola, ¿cómo estás?").texto).toBe("Hola, ¿cómo estás?");
  });
  it("todos los campos del formulario son obligatorios (lo exige OpenAI)", () => {
    expect([...FORMATO_DE_CITAS.esquema.required].sort()).toEqual(Object.keys(FORMATO_DE_CITAS.esquema.properties).sort());
  });
  it("quita las notas internas que la IA copie", () => {
    expect(leerOrden("[Sistema: se le mostraron los horarios disponibles]\n¿Cuál te sirve?").texto).toBe("¿Cuál te sirve?");
  });
});

describe("la IA no puede confirmar ni inventar horas", () => {
  it("detecta confirmaciones", () => {
    for (const t of ["¡Listo! Tu cita quedó agendada para el viernes", "Quedaste agendada", "Ya te agendé", "Tu cita está confirmada", "Cita confirmada ✅"]) {
      expect(afirmacionSinOrden(t), t).toBe("confirma");
    }
  });
  it("detecta horas ofrecidas", () => {
    for (const t of ["Tengo disponible a las 3:00 p. m.", "Hay cupo mañana a las 10 am"]) expect(afirmacionSinOrden(t), t).toBe("ofrece");
  });
  it("quita del mensaje las horas que la IA inventó", () => {
    expect(textoConHorarios("¡Claro! Elige el que te quede mejor:\n\n- Lunes:\n  - 8:00 a.m.\n  - 2:00 p.m.")).toBe("¡Claro! Elige el que te quede mejor:");
    expect(textoConHorarios("Tenemos libre a las 3:00 p. m.")).toBe("");
    expect(textoConHorarios("La limpieza cuesta $120.000. Déjame mostrarte los horarios")).toBe("La limpieza cuesta $120.000. Déjame mostrarte los horarios");
  });
  it("sin correo configurado, el formulario no lo tiene", () => {
    expect(formatoDeCitas({ pedirCorreo: false }).esquema.required).not.toContain("correo");
    expect(formatoDeCitas({ pedirCorreo: true }).esquema.required).toContain("correo");
  });
  it("detecta promesas que no se cumplen sin la acción", () => {
    for (const t of ["Voy a verificar los horarios disponibles", "Déjame mostrarte los horarios", "Voy a agendarte la cita", "Un momento, por favor."]) {
      expect(afirmacionSinOrden(t), t).toBe("promete");
    }
  });
  it("deja pasar lo normal", () => {
    for (const t of ["¿Quieres que te agende una valoración?", "¿Te gustaría dejar tu cita?", "Atendemos de lunes a viernes", "La valoración dura 30 minutos"]) {
      expect(afirmacionSinOrden(t), t).toBeNull();
    }
  });
});

describe("lo que le llega a la IA", () => {
  it("nunca el contenido de los mensajes de citas", () => {
    const oferta = textoDeOferta([b("2026-12-21T15:00")]);
    const conf = textoDeConfirmacionIa({ nombre: "Ana Pérez", servicio: "Valoración", inicioIso: b("2026-12-21T15:00"), lugar: "Calle 10", meetUrl: null });
    expect(notaParaLaIa({ direction: "out", origen: "agenda", body: oferta })).toBe("[Sistema: se le mostraron los horarios disponibles]");
    expect(notaParaLaIa({ direction: "out", origen: "agenda", body: conf })).toBe("[Sistema: se le envió la información de su cita]");
    // Las que manda una persona desde la Agenda.
    expect(notaParaLaIa({ direction: "out", origen: null, body: "Hola Ana, te confirmo nuestra cita: *Valoración*." })).toMatch(/Sistema/);
    expect(notaParaLaIa({ direction: "out", origen: "ia", body: "Hola, ¿en qué te ayudo?" })).toBeNull();
    expect(notaParaLaIa({ direction: "in", body: "https://meet.google.com/abc-defg-hij" })).toBeNull();
  });
  it("las instrucciones llevan servicios, horario general y las fechas correctas", () => {
    const s = seccionDeCitas(config(), AHORA, false);
    expect(s).toContain("viernes 18 dic = 2026-12-18 (hoy)");
    expect(s).toContain("lunes 21 dic = 2026-12-21");
    expect(s).toContain("Cita de valoración (30 min)");
    expect(s).toContain("lunes 8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.");
    expect(seccionDeCitas(config(), AHORA, true)).toContain("YA TIENE una cita");
  });
});

describe("configuración", () => {
  it("vacía o dañada usa valores sanos", () => {
    expect(leerConfig({})).toEqual(CONFIG_INICIAL);
    expect(leerConfig(null)).toEqual(CONFIG_INICIAL);
    const c = leerConfig({ horario: { "1": [{ desde: "10:00", hasta: "08:00" }, { desde: "x" }] }, diasAdelante: 999, servicios: [{ nombre: " ", minutos: 5 }] });
    expect(c.horario["1"]).toEqual([]);
    expect(c.diasAdelante).toBe(60);
    expect(c.servicios).toEqual(CONFIG_INICIAL.servicios);
  });
  it("ida y vuelta sin cambios", () => {
    const c = config({ margenMin: 0, anticipacionMin: 0, lugar: "Calle 10 # 43-20", datos: "cédula" });
    expect(leerConfig(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
  it("avisa qué falta antes de encender", () => {
    const vacio = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, []]));
    expect(errorDeConfig(config({ horario: vacio }))).toMatch(/al menos un día/);
    expect(errorDeConfig(config({ servicios: [{ nombre: "Cirugía", minutos: 300 }] }))).toMatch(/Cirugía/);
    expect(errorDeConfig(config({ horario: { ...vacio, "1": [{ desde: "08:00", hasta: "12:00" }, { desde: "11:00", hasta: "13:00" }] } }))).toMatch(/cruzan/);
    expect(errorDeConfig(config())).toBeNull();
  });
  it("encuentra el servicio aunque la IA lo escriba distinto", () => {
    const c = config({ servicios: [{ nombre: "Valoración", minutos: 30 }, { nombre: "Limpieza dental", minutos: 60 }] });
    expect(servicioDe(c, "limpieza").minutos).toBe(60);
    expect(servicioDe(c, "VALORACION").minutos).toBe(30);
    expect(servicioDe(c, null).nombre).toBe("Valoración");
  });
});
