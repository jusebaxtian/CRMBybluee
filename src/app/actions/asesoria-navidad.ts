"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlatformAdmin } from "@/lib/admin";
import { getImpersonatedWorkspaceId, getWorkspaceId, getWorkspaceRole } from "@/lib/workspace";
import { accesoDeConexion, conexionDelUsuario } from "@/lib/integraciones/google/acceso";
import { choquesCon, crearEvento, rangosOcupados } from "@/lib/integraciones/google/calendario";
import {
  ASESORIA_NAVIDAD,
  USUARIO_GOOGLE_ASESORIA,
  cuposLibres,
  enVentanaDeAgenda,
  esCupoValido,
  todosLosCupos,
  type Cupo,
} from "@/lib/temporadas/asesoria-navidad";
import { cuentaElegibleNavidad, reservaNavidadDe, type ReservaNavidad } from "@/lib/temporadas/asesoria-navidad-servidor";

const ERROR_GOOGLE = "No pudimos consultar la agenda del equipo. Intenta de nuevo en unos minutos.";

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const esAdmin = await isPlatformAdmin(supabase);
  const enModoSoporte = !!(await getImpersonatedWorkspaceId());
  const workspaceId = await getWorkspaceId(supabase);
  const rol = await getWorkspaceRole(supabase, workspaceId);
  const elegible = await cuentaElegibleNavidad(supabase, { workspaceId, rol, esAdminPlataforma: esAdmin, enModoSoporte });
  return { supabase, user, esAdmin, workspaceId, elegible };
}

async function accesoGoogle(): Promise<string | null> {
  const conexion = await conexionDelUsuario(USUARIO_GOOGLE_ASESORIA);
  if (!conexion) return null;
  const r = await accesoDeConexion(conexion);
  return "token" in r ? r.token : null;
}

/** Horarios libres para la ventana. El administrador los puede ver para probar (?vista=navidad). */
export async function cuposAsesoriaNavidad(): Promise<{ cupos: Cupo[] } | { error: string }> {
  const ctx = await contexto();
  if (!ctx || (!ctx.elegible && !ctx.esAdmin)) return { error: "Este regalo es para cuentas con plan activo." };
  const token = await accesoGoogle();
  if (!token) return { error: ERROR_GOOGLE };
  const todos = todosLosCupos();
  try {
    const [ocupados, { data: reservas }] = await Promise.all([
      rangosOcupados(token, todos[0].inicio, todos[todos.length - 1].fin),
      createAdminClient().from("asesorias_navidad").select("inicio"),
    ]);
    return { cupos: cuposLibres(ocupados, (reservas ?? []).map((r) => r.inicio as string)) };
  } catch (err) {
    console.error("asesoria navidad: no se pudieron leer los horarios:", err instanceof Error ? err.message : err);
    return { error: ERROR_GOOGLE };
  }
}

export async function reservarAsesoriaNavidad(inicioIso: string): Promise<{ reserva: ReservaNavidad } | { error: string }> {
  const ctx = await contexto();
  if (!ctx || !ctx.elegible || !ctx.workspaceId) return { error: "Este regalo es para dueños y administradores de cuentas con plan activo." };
  if (!enVentanaDeAgenda()) return { error: "El regalo se agenda solo el 23 y el 24 de diciembre." };
  const cupo = esCupoValido(inicioIso);
  if (!cupo || Date.parse(cupo.inicio) <= Date.now()) return { error: "Ese horario no está disponible." };

  const admin = createAdminClient();
  const ya = await reservaNavidadDe(admin, ctx.workspaceId);
  if (ya) return { error: "Tu cuenta ya agendó su asesoría de Navidad." };

  const token = await accesoGoogle();
  if (!token) return { error: ERROR_GOOGLE };
  try {
    const ocupados = await rangosOcupados(token, cupo.inicio, cupo.fin);
    if (choquesCon(ocupados, cupo.inicio, cupo.fin).length > 0) {
      return { error: "Ese horario se acaba de ocupar. Elige otro." };
    }
  } catch {
    return { error: ERROR_GOOGLE };
  }

  // Datos del cliente: el correo con el que se creo la cuenta (el del dueño).
  const [{ data: ws }, { data: dueno }] = await Promise.all([
    admin.from("workspaces").select("name, phone, plans(name)").eq("id", ctx.workspaceId).maybeSingle(),
    admin.from("workspace_members").select("user_id").eq("workspace_id", ctx.workspaceId).eq("role", "owner").limit(1).maybeSingle(),
  ]);
  const correoDueno = dueno?.user_id ? (await admin.auth.admin.getUserById(dueno.user_id)).data.user?.email ?? null : null;
  const email = correoDueno ?? ctx.user.email ?? "";
  if (!email) return { error: "Tu cuenta no tiene correo registrado. Escríbenos a soporte." };

  // Primero se aparta el cupo en la base: los unique evitan dos reservas por
  // cuenta y dos clientes en la misma hora, aunque lleguen al mismo tiempo.
  const { data: fila, error: errFila } = await admin
    .from("asesorias_navidad")
    .insert({ workspace_id: ctx.workspaceId, user_id: ctx.user.id, email, inicio: cupo.inicio, fin: cupo.fin })
    .select("id")
    .single();
  if (errFila || !fila) {
    const yaTiene = await reservaNavidadDe(admin, ctx.workspaceId);
    return { error: yaTiene ? "Tu cuenta ya agendó su asesoría de Navidad." : "Ese horario se acaba de ocupar. Elige otro." };
  }

  const nombre = (ws?.name as string | null) ?? "Cliente";
  const plan = (ws?.plans as unknown as { name: string } | null)?.name ?? "—";
  const quien = (ctx.user.user_metadata?.full_name as string | undefined)?.trim() || ctx.user.email || "";
  const invitados = [...new Set([email, ctx.user.email].filter((e): e is string => !!e))];
  try {
    const evento = await crearEvento(token, {
      crmEventoId: `asesoria-navidad-${fila.id}`,
      titulo: `🎄 Asesoría de Navidad · ${nombre}`,
      descripcion: [
        "Regalo de Navidad Bybluee: 1 hora gratis con el equipo de ingenieros",
        `(valor $${ASESORIA_NAVIDAD.valorCop.toLocaleString("es-CO")}) para automatizar, resolver dudas y temas de la plataforma.`,
        "",
        `Cliente: ${nombre}`,
        `Plan: ${plan}`,
        `Correo de la cuenta: ${email}`,
        ws?.phone ? `WhatsApp: +${ws.phone}` : null,
        `Agendado por: ${quien}`,
      ]
        .filter((l) => l !== null)
        .join("\n"),
      inicioIso: cupo.inicio,
      finIso: cupo.fin,
      invitadosEmails: invitados,
      conMeet: true,
    });
    await admin.from("asesorias_navidad").update({ google_event_id: evento.id, meet_url: evento.meetUrl }).eq("id", fila.id);
    return { reserva: { inicio: cupo.inicio, meetUrl: evento.meetUrl, email } };
  } catch (err) {
    console.error("asesoria navidad: no se pudo crear el evento:", err instanceof Error ? err.message : err);
    await admin.from("asesorias_navidad").delete().eq("id", fila.id);
    return { error: "No pudimos crear la cita en la agenda. Intenta de nuevo." };
  }
}
