import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DashboardChrome } from "@/components/layout/dashboard-chrome";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { esEquipoSoporte, isPlatformAdmin, soporteEn } from "@/lib/admin";
import { getWorkspaceId, getImpersonatedWorkspaceId, getWorkspaceRole } from "@/lib/workspace";
import { BromaInocentes } from "@/components/layout/broma-inocentes";
import { BROMA_INOCENTES, esDiaDeInocentes } from "@/lib/temporadas/temporadas";
import { RegaloNavidad } from "@/components/layout/regalo-navidad";
import { enVentanaDeAgenda } from "@/lib/temporadas/asesoria-navidad";
import { cuentaElegibleNavidad, reservaNavidadDe } from "@/lib/temporadas/asesoria-navidad-servidor";
import { COOKIE_EXPLORAR, faltaConectar } from "@/lib/whatsapp/sin-conexion";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const isAdmin = await isPlatformAdmin(supabase);
  const cookieDeSoporte = await getImpersonatedWorkspaceId();
  // Equipo de soporte (0195): tambien entra en modo soporte, pero solo al espacio
  // que tiene abierto en su sesion, y sin facturacion ni usuarios del cliente.
  const soporteDelEquipo = !isAdmin && cookieDeSoporte && (await soporteEn(supabase, cookieDeSoporte)) ? cookieDeSoporte : null;
  const impersonatedWorkspaceId = isAdmin ? cookieDeSoporte : soporteDelEquipo;
  const puedeDarSoporte = !isAdmin && !impersonatedWorkspaceId ? await esEquipoSoporte(supabase) : false;
  // Distinct from workspaceId below: that one falls back to the admin's own
  // workspace when not impersonating, so it's never null for an admin — this
  // is the one signal for "actually in modo soporte right now" (used to gate
  // the inbound-message sound so an admin isn't hearing every client's
  // messages while just browsing their own workspace).
  const isImpersonating = !!impersonatedWorkspaceId;
  const workspaceId = await getWorkspaceId(supabase);
  const workspaceRole = await getWorkspaceRole(supabase, workspaceId);
  // Vendedor (0160): asesor que ademas ve Dashboard, Contactos y Agenda (solo lo suyo).
  const esVendedor = workspaceRole === "agent" && !impersonatedWorkspaceId ? !!(await supabase.rpc("soy_vendedor")).data : false;

  // While impersonating, "Cambiar contraseña" must target the client being
  // viewed, not the admin's own login — otherwise an admin in modo soporte
  // would silently change their own password while thinking it was the
  // client's.
  let impersonatedOwnerId: string | null = null;
  // Solo el administrador cambia la contraseña del dueño; el equipo de soporte no (0195).
  if (impersonatedWorkspaceId && isAdmin) {
    const { data: ownerRow } = await supabase
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", impersonatedWorkspaceId)
      .eq("role", "owner")
      .limit(1)
      .maybeSingle();
    impersonatedOwnerId = ownerRow?.user_id ?? null;
  }

  const { data: workspace } = workspaceId
    ? await supabase
        .from("workspaces")
        .select("name, plan_id, access_disabled, status, promo_registro_id, plans(no_renovable)")
        .eq("id", workspaceId)
        .maybeSingle()
    : { data: null };

  // Trial expired or subscription lapsed: mirrors the middleware's route
  // lockout, but here it's just used to hide everything but Facturación
  // from the sidebar (admins impersonating still see the full menu).
  const billingLocked =
    (workspace?.status === "past_due" || workspace?.status === "canceled") &&
    !impersonatedWorkspaceId;

  // Admins bypass this while impersonating — they need to be able to inspect
  // a disabled account for support.
  if (workspace?.access_disabled && !impersonatedWorkspaceId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-8 text-center">
        <div>
          <h1 className="font-dash-display text-[22px] font-bold tracking-[-.4px] text-foreground">Cuenta desactivada</h1>
          <p className="mt-2 max-w-sm text-sm text-muted">
            Tu acceso a esta cuenta fue desactivado. Contacta a soporte si crees que esto es un error.
          </p>
        </div>
      </div>
    );
  }

  const workspaceName = workspace?.name ?? "Tu workspace";

  // Cuenta DEMO: se avisa en el perfil, con los dias que le quedan.
  const { data: planDelEspacio } = workspace?.plan_id
    ? await supabase.from("plans").select("is_demo").eq("id", workspace.plan_id).maybeSingle()
    : { data: null };
  let demo: { diasRestantes: number | null } | null = null;
  if (planDelEspacio?.is_demo && workspaceId) {
    const { data: suscripcion } = await supabase
      .from("subscriptions")
      .select("current_period_end")
      .eq("workspace_id", workspaceId)
      .order("current_period_end", { ascending: false })
      .limit(1)
      .maybeSingle();
    demo = {
      diasRestantes: suscripcion?.current_period_end
        ? Math.max(0, Math.ceil((new Date(suscripcion.current_period_end).getTime() - new Date().getTime()) / 86_400_000))
        : null,
    };
  }

  const { data: planModules } = workspace?.plan_id
    ? await supabase
        .from("plan_modules")
        .select("module_key")
        .eq("plan_id", workspace.plan_id)
    : { data: [] };
  // Mas los modulos que el administrador le habilito a este espacio aparte del plan (0162).
  const { data: modulosExtra } = workspaceId
    ? await supabase.from("workspace_modulos_extra").select("module_key").eq("workspace_id", workspaceId)
    : { data: [] };
  const enabledModules = [...new Set([...(planModules ?? []), ...(modulosExtra ?? [])].map((pm) => pm.module_key as string))];

  // Explicit scope filter — RLS also allows platform admins to read every notification,
  // which would otherwise leak other clients' targeted notifications into an admin's own dashboard.
  const scopeParts = [
    "scope.eq.all",
    `and(scope.eq.workspace,target_workspace_id.eq.${workspaceId})`,
  ];
  if (workspace?.plan_id) {
    scopeParts.push(`and(scope.eq.plan,target_plan_id.eq.${workspace.plan_id})`);
  }
  if (workspace?.status) {
    scopeParts.push(`and(scope.eq.status,target_status.eq.${workspace.status})`);
  }
  const scopeFilter = scopeParts.join(",");

  const nowIso = new Date().toISOString();
  let consultaDeAvisos = supabase
    .from("notifications")
    .select("id, title, body, created_at, cta_label, cta_url, modo")
    .or(scopeFilter)
    .lte("starts_at", nowIso)
    .or(`ends_at.is.null,ends_at.gte.${nowIso}`)
    // Avisos personales (recordatorios de un vendedor): solo para esa persona.
    // RLS ya lo filtra, pero el administrador de la plataforma lo salta.
    .or(`target_user_id.is.null,target_user_id.eq.${user.id}`);
  // Una cuenta DEMO no recibe las notificaciones marcadas "no mostrar a demos".
  if (demo) consultaDeAvisos = consultaDeAvisos.eq("excluir_demo", false);
  const { data: notifications } = await consultaDeAvisos.order("created_at", { ascending: false }).limit(20);

  const { data: reads } = workspaceId
    ? await supabase
        .from("notification_reads")
        .select("notification_id")
        .eq("workspace_id", workspaceId)
    : { data: [] };

  const readIds = new Set((reads ?? []).map((r) => r.notification_id));
  const notificationsWithRead = (notifications ?? []).map((n) => ({
    ...n,
    read: readIds.has(n.id),
  }));

  // La insignia de Conversaciones cuenta chats NO LEIDOS (con entrantes desde
  // la ultima vez que se abrio el chat), que es lo que la gente entiende como
  // "pendiente de ver". Decision del 14 sep 2026: contaba "sin responder" y
  // a un cliente le marcaba 99+ por chats viejos ya vistos. "Sin responder"
  // sigue en el dashboard y como filtro de la bandeja.
  const { data: noLeidos } = workspaceId
    ? await supabase.rpc("chats_sin_leer_total", { p_workspace: workspaceId, p_user: user.id })
    : { data: 0 };
  const unreadMessagesCount = Number(noLeidos ?? 0);

  // Videos de la ventana de bienvenida (primer ingreso): los que el
  // administrador marco en Admin > Capacitaciones (0202). Si no marco ninguno,
  // los 3 primeros incluidos por orden; nunca lecciones de un curso de pago.
  const { data: tutorialesDestacados } = await supabase
    .from("tutoriales")
    .select("id, titulo, descripcion, url, modulo, duracion, en_bienvenida")
    .eq("activo", true)
    .is("curso_id", null)
    .order("en_bienvenida", { ascending: false })
    .order("orden")
    .order("created_at")
    .limit(3)
    .then((r) => {
      const filas = r.data ?? [];
      const elegidos = filas.filter((t) => t.en_bienvenida);
      return { data: elegidos.length > 0 ? elegidos : filas };
    });

  const { data: supportSettings } = await supabase
    .from("platform_settings")
    .select("key, value")
    .in("key", ["support_whatsapp_number", "support_whatsapp_message"]);
  const supportWhatsappNumber =
    supportSettings?.find((s) => s.key === "support_whatsapp_number")?.value ?? null;
  const supportWhatsappMessage =
    supportSettings?.find((s) => s.key === "support_whatsapp_message")?.value ?? null;

  // Broma de los Santos Inocentes (28 dic 2026): solo dueños y administradores
  // de cuentas al dia, nunca en modo soporte, una sola vez por persona.
  let bromaInocentes = false;
  if (
    esDiaDeInocentes() &&
    !isImpersonating &&
    workspaceId &&
    (workspaceRole === "owner" || workspaceRole === "admin") &&
    !billingLocked &&
    workspace?.status !== "past_due" &&
    workspace?.status !== "canceled"
  ) {
    const [{ data: pausado }, { data: vista }] = await Promise.all([
      // espacio_pausado solo se puede llamar con la llave de servicio (0182).
      createAdminClient().rpc("espacio_pausado", { p_workspace: workspaceId }),
      supabase.from("bromas_vistas").select("broma").eq("user_id", user.id).eq("broma", BROMA_INOCENTES).maybeSingle(),
    ]);
    bromaInocentes = !pausado && !vista;
  }

  // Regalo de Navidad 2026 (0201): el 23 y el 24 de diciembre, dueños y
  // administradores de cuentas con plan de pago que aun no han agendado.
  let regaloNavidad = false;
  if (enVentanaDeAgenda() && workspaceId) {
    const elegible = await cuentaElegibleNavidad(supabase, {
      workspaceId,
      rol: workspaceRole,
      esAdminPlataforma: isAdmin,
      enModoSoporte: isImpersonating,
    });
    regaloNavidad = elegible && !(await reservaNavidadDe(supabase, workspaceId));
  }

  // Sin ningun numero conectado: boton de conectar en el menu y, hasta que
  // elija "Explorar sin conectar", la pantalla de bienvenida (24 dic 2026).
  const sinConexion = await faltaConectar(supabase, workspaceId, workspaceRole);
  const enBienvenida =
    sinConexion && !isImpersonating && (await cookies()).get(COOKIE_EXPLORAR)?.value !== workspaceId;

  // Las cuentas del regalo de Navidad ya tienen el video en "Tus primeros pasos".
  const enPrimerosPasos =
    !!workspace?.promo_registro_id && !!(workspace.plans as unknown as { no_renovable: boolean } | null)?.no_renovable;

  // Menu lateral encogido: se recuerda en una cookie para pintarlo igual desde el servidor.
  const menuEncogido = (await cookies()).get("menu_encogido")?.value === "1";

  return (
    <DashboardChrome
      menuEncogido={menuEncogido}
      workspaceName={workspaceName}
      demo={demo}
      workspaceRole={workspaceRole}
      esVendedor={esVendedor}
      billingLocked={billingLocked}
      isPlatformAdmin={isAdmin}
      puedeDarSoporte={puedeDarSoporte}
      sinFacturacion={!!soporteDelEquipo}
      enabledModules={enabledModules}
      unreadMessagesCount={unreadMessagesCount}
      supportWhatsappNumber={supportWhatsappNumber}
      supportWhatsappMessage={supportWhatsappMessage}
      userEmail={user.email ?? ""}
      notifications={notificationsWithRead}
      tutorialesDestacados={tutorialesDestacados ?? []}
      sinConexion={sinConexion}
      enBienvenida={enBienvenida || enPrimerosPasos}
      workspaceId={workspaceId}
      planId={workspace?.plan_id ?? null}
      workspaceStatus={workspace?.status ?? null}
      impersonatedOwnerId={impersonatedOwnerId}
      isImpersonating={isImpersonating}
      banner={
        impersonatedWorkspaceId ? <ImpersonationBanner workspaceName={workspaceName} equipo={!!soporteDelEquipo} /> : null
      }
    >
      {children}
      <BromaInocentes activa={bromaInocentes} nombreCuenta={workspaceName} />
      <RegaloNavidad activa={regaloNavidad} />
    </DashboardChrome>
  );
}
