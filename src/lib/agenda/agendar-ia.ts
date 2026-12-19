import type { createAdminClient } from "@/lib/supabase/admin";
import { getEnabledModuleKeys } from "@/lib/entitlements";
import { MODULO_GOOGLE_CALENDAR } from "@/lib/integraciones/google/contexto";
import { accesoDeConexion, conexionDelUsuario } from "@/lib/integraciones/google/acceso";
import { actualizarEvento, borrarEvento, crearEvento, rangosOcupados, type RangoOcupado } from "@/lib/integraciones/google/calendario";
import { duenoDelEspacio } from "@/lib/agenda/calendario-del-equipo";
import { sumarMinutos, textoDeFecha } from "@/lib/agenda/tiempo";
import { sendPushToUsers } from "@/lib/push/send";
import {
  diaDe,
  elegirOferta,
  estaLibre,
  horariosLibres,
  inicioPedido,
  leerConfig,
  rangoDeBusqueda,
  servicioDe,
  textoDeConfirmacionIa,
  textoDeOferta,
  textoParaPedirDatos,
  type ConfigDeAgenda,
  type OrdenDeCita,
  type Servicio,
} from "@/lib/agenda/citas-ia";

/**
 * Ejecuta las ordenes de citas del agente de IA: consulta el calendario del
 * dueno del espacio, reserva, mueve o cancela, y devuelve lo que se le dice al
 * cliente. No envia nada por WhatsApp: de eso se encarga quien lo llama.
 */

type Supabase = ReturnType<typeof createAdminClient>;

export type MensajeDeCita = {
  texto: string;
  opciones?: string[];
  /** Las opciones son para mover esta cita en concreto. */
  citaId?: string;
};
export type ResultadoDeCita = {
  mensajes: MensajeDeCita[];
  /** Si viene, el chat pasa a una persona con este motivo. */
  pasarAHumano?: string;
};

export type ContextoDeCitas = {
  workspaceId: string;
  contactId: string | null;
  conversationId: string | null;
  config: ConfigDeAgenda;
  nombreAgente: string;
  /** Ultimos horarios ofrecidos en este chat. */
  oferta: string[];
  /** Chat de prueba: consulta los horarios reales, pero no reserva ni avisa. */
  simular?: boolean;
  /** La orden es sobre esta cita (botones del recordatorio), aunque el cliente tenga varias. */
  citaId?: string | null;
};

/** Cuantas citas futuras puede tener un mismo contacto por medio del agente. */
const MAX_CITAS_POR_CONTACTO = 3;

const SIN_AGENDA = "Déjame confirmar la agenda con el equipo y en un momento te escriben por aquí para dejar tu cita lista. 🙌";

/** La configuracion de citas de un agente si esta encendida y el plan la incluye; si no, null. */
export async function agendaDelAgente(
  supabase: Supabase,
  workspaceId: string,
  agente: { agenda_activa?: boolean | null; agenda_config?: unknown }
): Promise<ConfigDeAgenda | null> {
  if (!agente.agenda_activa) return null;
  if (!(await getEnabledModuleKeys(supabase as never, workspaceId)).includes(MODULO_GOOGLE_CALENDAR)) return null;
  return leerConfig(agente.agenda_config);
}

type CitaIa = { id: string; titulo: string; inicio: string; fin: string; meet_url: string | null; google_event_id: string | null };

/** Las citas futuras que el agente le agendo a este contacto, la mas cercana primero. */
export async function citasDelContacto(supabase: Supabase, workspaceId: string, contactId: string | null): Promise<CitaIa[]> {
  if (!contactId) return [];
  const { data } = await supabase
    .from("agenda_eventos")
    .select("id, titulo, inicio, fin, meet_url, google_event_id")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", contactId)
    .eq("origen", "ia")
    .eq("estado", "confirmado")
    .gt("inicio", new Date().toISOString())
    .order("inicio");
  return (data ?? []) as CitaIa[];
}

type Calendario = { conexionId: string; token: string; ocupados: RangoOcupado[] };

/** El calendario del dueno con todo lo ocupado: lo de Google y lo que ya esta en la Agenda. */
async function abrirCalendario(
  supabase: Supabase,
  workspaceId: string,
  config: ConfigDeAgenda,
  sinCita?: CitaIa
): Promise<Calendario | { error: string }> {
  const dueno = await duenoDelEspacio(workspaceId);
  const conexion = dueno ? await conexionDelUsuario(dueno) : null;
  if (!conexion) return { error: "el dueño de la cuenta no tiene conectado su Google Calendar." };
  const acceso = await accesoDeConexion(conexion);
  if ("error" in acceso) return { error: "la conexión con Google Calendar falló. Revísala en Configuración → Integraciones." };

  const { desde, hasta } = rangoDeBusqueda(config, Date.now());
  try {
    const [deGoogle, { data: deLaAgenda, error }] = await Promise.all([
      rangosOcupados(acceso.token, desde, hasta),
      supabase
        .from("agenda_eventos")
        .select("id, inicio, fin")
        .eq("conexion_id", conexion.id)
        .eq("estado", "confirmado")
        .gt("fin", desde)
        .lt("inicio", hasta),
    ]);
    if (error) throw new Error(error.message);
    const mismaHora = (o: RangoOcupado) =>
      !!sinCita && Date.parse(o.start) === Date.parse(sinCita.inicio) && Date.parse(o.end) === Date.parse(sinCita.fin);
    return {
      conexionId: conexion.id,
      token: acceso.token,
      ocupados: [
        // Al cambiar una cita, su propia hora no estorba.
        ...deGoogle.filter((o) => !mismaHora(o)),
        ...(deLaAgenda ?? []).filter((e) => e.id !== sinCita?.id).map((e) => ({ start: e.inicio as string, end: e.fin as string })),
      ],
    };
  } catch (err) {
    console.error(`citas IA: no se pudo leer el calendario (workspace=${workspaceId}):`, err instanceof Error ? err.message : err);
    return { error: "no se pudo consultar Google Calendar." };
  }
}

const nombreDelServicio = (cita: CitaIa) => cita.titulo.split(" · ")[0] || "Cita";

function ofrecer(libres: string[], orden: Pick<OrdenDeCita, "dia" | "jornada">, aviso?: string): ResultadoDeCita {
  const { opciones, exacto } = elegirOferta(libres, orden);
  if (opciones.length === 0) {
    return {
      mensajes: [{ texto: "No tengo horarios libres en estos días. Le paso tu solicitud a una persona del equipo para encontrarte un espacio. 🙌" }],
      pasarAHumano: "quiere una cita y no hay horarios libres.",
    };
  }
  const porDefecto = exacto
    ? null
    : orden.dia
      ? "Ese día no tengo cupo, pero estos son los horarios más cercanos:"
      : "Ese horario no lo tengo libre, pero estos sí:";
  return { mensajes: [{ texto: textoDeOferta(opciones, aviso ?? porDefecto), opciones }] };
}

export async function ejecutarOrden(supabase: Supabase, ctx: ContextoDeCitas, orden: OrdenDeCita): Promise<ResultadoDeCita> {
  const { config, workspaceId } = ctx;
  const todas = await citasDelContacto(supabase, workspaceId, ctx.contactId);
  const citas = ctx.citaId ? todas.filter((c) => c.id === ctx.citaId) : todas;
  if (ctx.citaId && citas.length === 0) {
    return { mensajes: [{ texto: "Esa cita ya no está activa. Si quieres agendar otra, dime qué día te sirve y te muestro los horarios. 🙌" }] };
  }

  if (orden.accion === "confirmar") return confirmar(supabase, ctx, citas[0] ?? null);

  if (orden.accion === "consultar") {
    if (citas.length === 0) {
      return { mensajes: [{ texto: "No veo una cita agendada a tu nombre. ¿Quieres que te muestre los horarios disponibles?" }] };
    }
    const lineas = citas.map((c) => `🗓️ *${nombreDelServicio(c)}*: ${textoDeFecha(c.inicio)}${c.meet_url ? `\n💻 ${c.meet_url}` : ""}`);
    const lugar = config.lugar && !config.conMeet ? [`📍 ${config.lugar}`] : [];
    return { mensajes: [{ texto: [citas.length === 1 ? "Esta es tu cita:" : "Estas son tus citas:", ...lineas, ...lugar].join("\n") }] };
  }

  // Con varias citas no se adivina cual mover o cancelar.
  if ((orden.accion === "cambiar" || orden.accion === "cancelar") && citas.length > 1) {
    return {
      mensajes: [{ texto: "Tienes más de una cita. Una persona del equipo te ayuda con el cambio en un momento. 🙌" }],
      pasarAHumano: "quiere cambiar o cancelar una cita y tiene varias.",
    };
  }
  if (orden.accion === "cancelar") return cancelar(supabase, ctx, citas[0] ?? null);

  const cita = orden.accion === "cambiar" ? (citas[0] ?? null) : null;
  if (orden.accion === "cambiar" && !cita && !ctx.simular) {
    return { mensajes: [{ texto: "No veo una cita agendada a tu nombre para cambiarla. ¿Quieres que te muestre los horarios disponibles?" }] };
  }

  const servicio: Servicio = cita
    ? { nombre: nombreDelServicio(cita), minutos: Math.round((Date.parse(cita.fin) - Date.parse(cita.inicio)) / 60_000) }
    : servicioDe(config, orden.servicio);

  const inicio = orden.accion === "horarios" ? null : inicioPedido(orden, ctx.oferta);
  // Dos mensajes seguidos del cliente pueden pedir la misma cita dos veces: ya la tiene, se le recuerda.
  const yaEsSuya = inicio && citas.find((c) => Date.parse(c.inicio) === Date.parse(inicio));
  if (yaEsSuya) return { mensajes: [{ texto: `Ya tienes tu cita para el ${textoDeFecha(yaEsSuya.inicio)}. ¡Te esperamos! 🙌` }] };

  // Un "gracias" despues de agendar no debe volver a ofrecer horarios.
  if (orden.accion === "agendar" && !inicio && citas.length > 0) {
    return { mensajes: [{ texto: `Ya tienes tu cita para el ${textoDeFecha(citas[0].inicio)}. Si necesitas otra, dime qué día te sirve. 🙌` }] };
  }

  const calendario = await abrirCalendario(supabase, workspaceId, config, cita ?? undefined);
  if ("error" in calendario) return { mensajes: [{ texto: SIN_AGENDA }], pasarAHumano: `quiere una cita y ${calendario.error}` };

  const libres = horariosLibres(config, servicio, calendario.ocupados, Date.now());
  const deEstaCita = (r: ResultadoDeCita): ResultadoDeCita =>
    ctx.citaId ? { ...r, mensajes: r.mensajes.map((m) => (m.opciones ? { ...m, citaId: ctx.citaId! } : m)) } : r;
  if (!inicio) return deEstaCita(ofrecer(libres, orden, orden.accion === "horarios" ? undefined : "📅 Elige uno de estos horarios para dejarla lista:"));

  const dia = diaDe(inicio);
  if (!estaLibre(config, servicio, calendario.ocupados, Date.now(), inicio)) {
    return deEstaCita(ofrecer(libres, { dia, jornada: null }, "Ese horario no está disponible. Estos sí:"));
  }
  if (orden.accion === "agendar" && citas.length >= MAX_CITAS_POR_CONTACTO) {
    return {
      mensajes: [{ texto: "Ya tienes varias citas agendadas. Una persona del equipo te ayuda con la siguiente. 🙌" }],
      pasarAHumano: "quiere otra cita y ya tiene varias.",
    };
  }

  // Sin nombre no se reserva, aunque la IA se adelante.
  if (orden.accion === "agendar" && !orden.nombre) return { mensajes: [{ texto: textoParaPedirDatos(config) }] };

  const fin = sumarMinutos(inicio, servicio.minutos);
  const confirmacion = (meetUrl: string | null) =>
    textoDeConfirmacionIa({
      nombre: orden.nombre,
      servicio: servicio.nombre,
      inicioIso: inicio,
      lugar: config.conMeet ? "" : config.lugar,
      meetUrl,
      cambio: orden.accion === "cambiar",
    });
  if (ctx.simular || !ctx.contactId) {
    return { mensajes: [{ texto: confirmacion(config.conMeet ? "(aquí va el enlace de la reunión)" : null) }] };
  }

  const { data: contacto } = await supabase.from("contacts").select("name, wa_id").eq("id", ctx.contactId).maybeSingle();
  const nombre = orden.nombre ?? ((contacto?.name as string | null)?.trim() || null);
  const titulo = cita?.titulo ?? `${servicio.nombre} · ${nombre ?? contacto?.wa_id ?? "Cliente"}`.slice(0, 200);
  const descripcion = [
    nombre ? `Nombre: ${nombre}` : null,
    contacto?.wa_id ? `WhatsApp: +${contacto.wa_id}` : null,
    orden.correo ? `Correo: ${orden.correo}` : null,
    orden.datos ? `Datos: ${orden.datos}` : null,
    "",
    `Agendado por: ${ctx.nombreAgente} (agente de IA)`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const { data: id, error } = await supabase.rpc("reservar_cita_ia", {
    p_workspace: workspaceId,
    p_conexion: calendario.conexionId,
    p_contacto: ctx.contactId,
    p_conversacion: ctx.conversationId,
    p_titulo: titulo,
    p_descripcion: descripcion,
    p_inicio: inicio,
    p_fin: fin,
    p_margen_min: config.margenMin,
    p_correo: orden.correo,
    p_con_meet: config.conMeet,
    p_cita: cita?.id ?? null,
  });
  if (error) {
    console.error(`citas IA: no se pudo guardar la cita (workspace=${workspaceId}):`, error.message);
    return { mensajes: [{ texto: SIN_AGENDA }], pasarAHumano: "eligió un horario y la cita no se pudo guardar." };
  }
  if (!id) {
    // Alguien la tomo entre la consulta y la reserva. Si fue este mismo cliente (dos mensajes
    // seguidos), la otra respuesta ya se lo confirma.
    const ahora = await citasDelContacto(supabase, workspaceId, ctx.contactId);
    if (ahora.some((c) => Date.parse(c.inicio) === Date.parse(inicio))) return { mensajes: [] };
    const tomado = { start: inicio, end: sumarMinutos(inicio, servicio.minutos) };
    const restantes = horariosLibres(config, servicio, [...calendario.ocupados, tomado], Date.now());
    return deEstaCita(ofrecer(restantes, { dia, jornada: null }, "Ese horario se acaba de ocupar. Estos siguen libres:"));
  }

  let meetUrl = cita?.meet_url ?? null;
  try {
    if (cita) {
      if (cita.google_event_id) await actualizarEvento(calendario.token, cita.google_event_id, { inicioIso: inicio, finIso: fin });
    } else {
      const creado = await crearEvento(calendario.token, {
        crmEventoId: id as string,
        titulo,
        descripcion,
        inicioIso: inicio,
        finIso: fin,
        invitadosEmails: orden.correo ? [orden.correo] : [],
        conMeet: config.conMeet,
      });
      meetUrl = creado.meetUrl;
      await supabase.from("agenda_eventos").update({ google_event_id: creado.id, meet_url: creado.meetUrl }).eq("id", id as string);
    }
  } catch (err) {
    // Sin citas a medias: si Google no la acepto, la Agenda queda como estaba.
    console.error(`citas IA: Google no guardó la cita (workspace=${workspaceId}):`, err instanceof Error ? err.message : err);
    if (cita) await supabase.from("agenda_eventos").update({ inicio: cita.inicio, fin: cita.fin }).eq("id", cita.id);
    else await supabase.from("agenda_eventos").delete().eq("id", id as string);
    return {
      mensajes: [{ texto: SIN_AGENDA }],
      pasarAHumano: `eligió ${textoDeFecha(inicio)} y Google Calendar no guardó la cita.`,
    };
  }

  await avisarCita(supabase, ctx, cita ? "🔁 Un cliente cambió su cita" : "📅 Nueva cita agendada por el agente", `${titulo} · ${textoDeFecha(inicio)}`);
  return { mensajes: [{ texto: confirmacion(meetUrl) }] };
}

/** El cliente dice que si asistira: queda anotado en la Agenda y se le avisa al equipo una sola vez. */
async function confirmar(supabase: Supabase, ctx: ContextoDeCitas, cita: CitaIa | null): Promise<ResultadoDeCita> {
  if (!cita) {
    return { mensajes: [{ texto: "No veo una cita agendada a tu nombre. ¿Quieres que te muestre los horarios disponibles?" }] };
  }
  const { data: nueva, error } = await supabase
    .from("agenda_eventos")
    .update({ confirmada_el: new Date().toISOString() })
    .eq("id", cita.id)
    .is("confirmada_el", null)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`citas IA: no se pudo anotar la confirmación (workspace=${ctx.workspaceId}):`, error.message);
    return { mensajes: [{ texto: "¡Gracias por avisar! Ya se lo paso al equipo. 🙌" }], pasarAHumano: "confirmó que asistirá a su cita y no se pudo anotar en la Agenda." };
  }
  if (nueva) await avisarCita(supabase, ctx, "✅ Un cliente confirmó su cita", `${cita.titulo} · ${textoDeFecha(cita.inicio)}`);
  const donde = cita.meet_url ? `\n💻 ${cita.meet_url}` : ctx.config.lugar && !ctx.config.conMeet ? `\n📍 ${ctx.config.lugar}` : "";
  return { mensajes: [{ texto: `✅ ¡Gracias por confirmar! Te esperamos el ${textoDeFecha(cita.inicio)}.${donde}` }] };
}

async function cancelar(supabase: Supabase, ctx: ContextoDeCitas, cita: CitaIa | null): Promise<ResultadoDeCita> {
  if (!cita) {
    const texto = ctx.simular
      ? "Listo, tu cita quedó cancelada. Si quieres otra fecha, con gusto te ayudo."
      : "No veo una cita agendada a tu nombre para cancelarla.";
    return { mensajes: [{ texto }] };
  }
  if (cita.google_event_id) {
    const dueno = await duenoDelEspacio(ctx.workspaceId);
    const conexion = dueno ? await conexionDelUsuario(dueno) : null;
    const acceso = conexion ? await accesoDeConexion(conexion) : { error: "sin conexión" };
    try {
      if ("error" in acceso) throw new Error(acceso.error);
      await borrarEvento(acceso.token, cita.google_event_id);
    } catch (err) {
      console.error(`citas IA: Google no canceló la cita (workspace=${ctx.workspaceId}):`, err instanceof Error ? err.message : err);
      return {
        mensajes: [{ texto: "Le paso tu cancelación al equipo y en un momento te la confirman por aquí. 🙌" }],
        pasarAHumano: `quiere cancelar su cita de ${textoDeFecha(cita.inicio)} y no se pudo quitar de Google Calendar.`,
      };
    }
  }
  await supabase
    .from("agenda_eventos")
    .update({ estado: "cancelado", cancelado_desde: "crm", updated_at: new Date().toISOString() })
    .eq("id", cita.id);
  await avisarCita(supabase, ctx, "❌ Un cliente canceló su cita", `${cita.titulo} · ${textoDeFecha(cita.inicio)}`);
  return { mensajes: [{ texto: `Listo, cancelé tu cita del ${textoDeFecha(cita.inicio)}. Si quieres otra fecha, con gusto te ayudo.` }] };
}

/** Campana y celular para los duenos, los administradores y el asesor del chat. Nunca lanza. */
export async function avisarCita(supabase: Supabase, ctx: Pick<ContextoDeCitas, "workspaceId" | "conversationId">, titulo: string, cuerpo: string) {
  try {
    const [{ data: admins }, { data: chat }] = await Promise.all([
      supabase.from("workspace_members").select("user_id").eq("workspace_id", ctx.workspaceId).in("role", ["owner", "admin"]),
      supabase.from("conversations").select("assigned_agent_id").eq("id", ctx.conversationId ?? "").maybeSingle(),
    ]);
    const todos = [...(admins ?? []).map((a) => a.user_id as string), chat?.assigned_agent_id as string | null | undefined];
    const ids = [...new Set(todos.filter((x): x is string => !!x))];
    if (ids.length === 0) return;
    const url = `/dashboard/inbox/${ctx.conversationId}`;
    const { error } = await supabase.from("notifications").insert(
      ids.map((userId) => ({
        title: titulo,
        body: cuerpo,
        scope: "workspace",
        target_workspace_id: ctx.workspaceId,
        target_user_id: userId,
        cta_label: "Ir al chat",
        cta_url: url,
        ends_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      }))
    );
    if (error) console.error("citas IA: no se pudo crear el aviso:", error.message);
    await sendPushToUsers(supabase, ids, { title: titulo, body: cuerpo, url, tag: `cita-ia-${ctx.conversationId}` });
  } catch (err) {
    console.error("citas IA: aviso fallido:", err instanceof Error ? err.message : err);
  }
}
