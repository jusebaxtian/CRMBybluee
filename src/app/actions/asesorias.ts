"use server";

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesoDeConexion, conexionDelUsuario } from "@/lib/integraciones/google/acceso";
import { choquesCon, crearEvento, rangosOcupados } from "@/lib/integraciones/google/calendario";
import { USUARIO_GOOGLE_ASESORIA } from "@/lib/temporadas/asesoria-navidad";
import { componerTelefono } from "@/lib/auth/telefono";
import { correoValido } from "@/lib/agenda/tiempo";
import { sendPushToUsers } from "@/lib/push/send";
import {
  TIPOS,
  descripcionDeAsesoria,
  diaLargo,
  horaDe,
  horarioValido,
  horariosLibres,
  limpiarMotivo,
  limpiarNombre,
  todosLosHorarios,
  type DatosDeReserva,
  type Horario,
  type TipoDePersona,
} from "@/lib/asesorias/asesorias";

const ERROR_AGENDA = "No pudimos abrir la agenda. Intenta de nuevo en un momento.";
const OCUPADO = "Ese horario se acaba de ocupar. Elige otro.";

/** Solo en desarrollo: prueba la pagina sin tocar Google ni la base (ASESORIAS_DEMO=1). */
const DEMO = process.env.NODE_ENV !== "production" && process.env.ASESORIAS_DEMO === "1";

// La pagina es publica: los horarios se consultan como maximo cada 15 segundos.
let guardados: { hasta: number; horarios: Horario[] } | null = null;

// Intentos de reserva por IP en la ultima hora.
const intentos = new Map<string, number[]>();
function demasiados(ip: string): boolean {
  const hace1h = Date.now() - 3_600_000;
  if (intentos.size > 5000) intentos.clear();
  const previos = (intentos.get(ip) ?? []).filter((t) => t > hace1h);
  previos.push(Date.now());
  intentos.set(ip, previos);
  return previos.length > 10;
}

async function reservadas() {
  const todos = todosLosHorarios();
  const { data, error } = await createAdminClient()
    .from("agenda_eventos")
    .select("inicio, invitado_email")
    .eq("origen", "asesoria")
    .eq("estado", "confirmado")
    .gte("inicio", todos[0].inicio)
    .lte("inicio", todos[todos.length - 1].inicio);
  if (error) throw new Error(error.message);
  return (data ?? []) as { inicio: string; invitado_email: string | null }[];
}

export async function horariosDeAsesoria(): Promise<{ horarios: Horario[] } | { error: string }> {
  if (DEMO) return { horarios: horariosLibres([], [todosLosHorarios()[2].inicio]) };
  if (guardados && guardados.hasta > Date.now()) return { horarios: guardados.horarios };
  try {
    const conexion = await conexionDelUsuario(USUARIO_GOOGLE_ASESORIA);
    const acceso = conexion ? await accesoDeConexion(conexion) : null;
    if (!acceso || "error" in acceso) return { error: ERROR_AGENDA };
    const todos = todosLosHorarios();
    const [ocupados, filas] = await Promise.all([
      rangosOcupados(acceso.token, todos[0].inicio, todos[todos.length - 1].fin),
      reservadas(),
    ]);
    const horarios = horariosLibres(ocupados, filas.map((f) => f.inicio));
    guardados = { hasta: Date.now() + 15_000, horarios };
    return { horarios };
  } catch (err) {
    console.error("asesorias: no se pudieron leer los horarios:", err instanceof Error ? err.message : err);
    return { error: ERROR_AGENDA };
  }
}

export type ResultadoDeReserva =
  | { ok: true; inicio: string; correo: string; meetUrl: string | null }
  | { ok: false; error: string; ocupado?: boolean };

export async function reservarAsesoria(d: DatosDeReserva & { sitio?: string }): Promise<ResultadoDeReserva> {
  const error = (texto: string, ocupado = false): ResultadoDeReserva => ({ ok: false, error: texto, ocupado });

  // Campo trampa: las personas no lo ven; los robots lo llenan.
  if (d?.sitio) return error("No se pudo agendar.");
  const horario = horarioValido(String(d?.inicio ?? ""));
  if (!horario) return error("Ese horario ya no está disponible. Elige otro.", true);
  const nombre = limpiarNombre(String(d.nombre ?? ""));
  if (!nombre) return error("Escribe tu nombre, solo con letras.");
  const correo = String(d.correo ?? "").trim().toLowerCase();
  if (correo.length > 200 || !correoValido(correo)) return error("Revisa tu correo: ahí te llega el enlace de la reunión.");
  const tel = componerTelefono(String(d.pais ?? "CO"), String(d.telefono ?? ""));
  if (!tel) return error("Revisa tu número de WhatsApp.");
  if (!Object.hasOwn(TIPOS, String(d.tipo))) return error("Cuéntanos si eres cliente nuevo o ya eres cliente.");
  const tipo = d.tipo as TipoDePersona;
  const motivo = limpiarMotivo(String(d.motivo ?? ""));
  if (!motivo) return error("Cuéntanos en una frase el motivo de la reunión.");

  if (DEMO) return { ok: true, inicio: horario.inicio, correo, meetUrl: "https://meet.google.com/demo" };

  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "sin-ip";
  if (demasiados(ip)) return error("Hiciste muchos intentos seguidos. Espera un rato o escríbenos por WhatsApp.");

  const admin = createAdminClient();
  const conexion = await conexionDelUsuario(USUARIO_GOOGLE_ASESORIA);
  if (!conexion) return error(ERROR_AGENDA);
  const [acceso, { data: datos }] = await Promise.all([
    accesoDeConexion(conexion),
    admin.from("integraciones_conexiones").select("workspace_id").eq("id", conexion.id).maybeSingle(),
  ]);
  const workspaceId = datos?.workspace_id as string | undefined;
  if ("error" in acceso || !workspaceId) return error(ERROR_AGENDA);

  try {
    const [ocupados, filas] = await Promise.all([rangosOcupados(acceso.token, horario.inicio, horario.fin), reservadas()]);
    const suya = filas.find((f) => f.invitado_email === correo && Date.parse(f.inicio) > Date.now());
    if (suya) {
      return error(`Ya tienes una cita el ${diaLargo(suya.inicio)} a las ${horaDe(suya.inicio)}. Para cambiarla, escríbenos por WhatsApp.`);
    }
    if (choquesCon(ocupados, horario.inicio, horario.fin).length > 0) {
      guardados = null;
      return error(OCUPADO, true);
    }
  } catch (err) {
    console.error("asesorias: no se pudo revisar el horario:", err instanceof Error ? err.message : err);
    return error(ERROR_AGENDA);
  }

  // Si ya es contacto del CRM (por correo o por WhatsApp), la cita queda en su ficha.
  const porCorreo = await admin.rpc("agenda_contacto_por_correo", { p_workspace: workspaceId, p_correo: correo });
  let contactId = (porCorreo.data as string | null) ?? null;
  if (!contactId) {
    const { data } = await admin.from("contacts").select("id").eq("workspace_id", workspaceId).eq("wa_id", tel.digitos).maybeSingle();
    contactId = (data?.id as string | undefined) ?? null;
  }

  const titulo = `Asesoría Bybluee · ${nombre}`;
  const descripcion = descripcionDeAsesoria({ nombre, tipo, telefono: tel.e164, correo, motivo });

  // Primero se aparta en la base: el indice unico (0206) evita dos personas en la misma hora.
  const { data: fila, error: errFila } = await admin
    .from("agenda_eventos")
    .insert({
      workspace_id: workspaceId,
      conexion_id: conexion.id,
      contact_id: contactId,
      titulo,
      descripcion,
      inicio: horario.inicio,
      fin: horario.fin,
      invitado_email: correo,
      invitados: [correo],
      con_meet: true,
      estado: "confirmado",
      origen: "asesoria",
      nombre_externo: nombre,
      created_by: USUARIO_GOOGLE_ASESORIA,
    })
    .select("id")
    .single();
  guardados = null;
  if (errFila || !fila) {
    if (errFila?.code === "23505") return error(OCUPADO, true);
    console.error("asesorias: no se pudo guardar la cita:", errFila?.message);
    return error("No se pudo guardar tu cita. Intenta de nuevo.");
  }

  let meetUrl: string | null;
  try {
    const evento = await crearEvento(acceso.token, {
      crmEventoId: fila.id as string,
      titulo,
      descripcion,
      inicioIso: horario.inicio,
      finIso: horario.fin,
      invitadosEmails: [correo],
      conMeet: true,
    });
    meetUrl = evento.meetUrl;
    const { error: errAct } = await admin
      .from("agenda_eventos")
      .update({ google_event_id: evento.id, meet_url: evento.meetUrl })
      .eq("id", fila.id);
    if (errAct) console.error("asesorias: la cita quedo sin su id de Google:", errAct.message);
  } catch (err) {
    console.error("asesorias: Google no creo el evento:", err instanceof Error ? err.message : err);
    await admin.from("agenda_eventos").delete().eq("id", fila.id);
    return error("No pudimos crear la cita. Intenta de nuevo.");
  }

  // Aviso para Sebastian: campana y celular. Si falla, la cita igual queda.
  const aviso = {
    title: `📅 Nueva asesoría: ${nombre}`,
    body: `${diaLargo(horario.inicio)}, ${horaDe(horario.inicio)} · ${TIPOS[tipo]} · ${motivo.slice(0, 120)}`,
  };
  try {
    const { error: errAviso } = await admin.from("notifications").insert({
      ...aviso,
      scope: "workspace",
      target_workspace_id: workspaceId,
      target_user_id: USUARIO_GOOGLE_ASESORIA,
      cta_label: "Ver agenda",
      cta_url: "/dashboard/agenda",
      ends_at: horario.fin,
    });
    if (errAviso) console.error("asesorias: no se pudo crear la notificacion:", errAviso.message);
    await sendPushToUsers(admin, [USUARIO_GOOGLE_ASESORIA], { ...aviso, url: "/dashboard/agenda", tag: `asesoria-${fila.id}` });
  } catch (err) {
    console.error("asesorias: no se pudo avisar:", err instanceof Error ? err.message : err);
  }

  return { ok: true, inicio: horario.inicio, correo, meetUrl };
}
