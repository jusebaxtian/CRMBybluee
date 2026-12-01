import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_SERVER_URL, SUPABASE_ANON_KEY, SUPABASE_COOKIE_NAME } from "./config";
import { estaBloqueada, ipDelVisitante, PAGINA_BLOQUEADA } from "@/lib/seguridad/ip-bloqueada";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    SUPABASE_SERVER_URL,
    SUPABASE_ANON_KEY,
    {
      cookieOptions: { name: SUPABASE_COOKIE_NAME },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IPs bloqueadas (0196): desde una IP de la lista no se abre nada del CRM. Los
  // webhooks de Meta, Bold y Wompi no pasan por aqui (vienen de sus servidores).
  const ruta = request.nextUrl.pathname;
  const esWebhook = ruta.startsWith("/api/whatsapp/webhook") || ruta.startsWith("/api/bold") || ruta.startsWith("/api/wompi");
  if (!esWebhook) {
    const ip = ipDelVisitante(request.headers);
    const bloqueada = await estaBloqueada(ip, async (x) => (await supabase.rpc("ip_bloqueada", { p_ip: x })).data === true);
    if (bloqueada) {
      if (ruta.startsWith("/api/")) return NextResponse.json({ error: "Acceso bloqueado." }, { status: 403 });
      return new NextResponse(PAGINA_BLOQUEADA, { status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
  }

  // Refreshes the auth token if expired — required for Server Components to see a valid session.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  if (user && pathname.startsWith("/dashboard")) {
    // Platform admins impersonating a workspace bypass every gate below —
    // they need full access to support a locked-out or agent-only account.
    const impersonatedId = request.cookies.get("impersonate_workspace_id")?.value;
    let isImpersonatingAdmin = false;
    if (impersonatedId) {
      const { data: adminRow } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      isImpersonatingAdmin = !!adminRow;
      // Equipo de soporte (0195): entra al espacio que tiene abierto, pero nunca
      // a la facturacion del cliente.
      if (!isImpersonatingAdmin && (await supabase.rpc("soporte_en", { p_workspace: impersonatedId })).data === true) {
        if (pathname.startsWith("/dashboard/billing")) {
          const url = request.nextUrl.clone();
          url.pathname = "/dashboard";
          return NextResponse.redirect(url);
        }
        return supabaseResponse;
      }
    }

    // La pantalla para elegir el cliente al que se le da soporte (equipo de soporte).
    if (pathname.startsWith("/dashboard/soporte")) {
      if ((await supabase.rpc("es_equipo_soporte")).data === true) return supabaseResponse;
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }

    if (!isImpersonatingAdmin) {
      const { data: membership } = await supabase
        .from("workspace_members")
        .select("role, workspaces(status)")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      // Entro con Google y todavia no creo su espacio: nada del panel tiene
      // sentido sin espacio, asi que primero completa el registro. Los
      // administradores de la plataforma sin espacio propio no aplican.
      if (!membership) {
        const { data: adminRow } = await supabase
          .from("platform_admins")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!adminRow) {
          const url = request.nextUrl.clone();
          url.pathname = "/completar-registro";
          return NextResponse.redirect(url);
        }
      }

      const workspaceStatus = (membership as unknown as { workspaces: { status: string } | null })
        ?.workspaces?.status;

      // Trial expired or payment lapsed: total lockout except Facturación,
      // for every role — there's nothing to do in the app until they pay.
      if (
        (workspaceStatus === "past_due" || workspaceStatus === "canceled") &&
        !pathname.startsWith("/dashboard/billing")
      ) {
        const url = request.nextUrl.clone();
        url.pathname = "/dashboard/billing";
        return NextResponse.redirect(url);
      }

      // Agents only get the inbox — every other /dashboard/* route bounces back there.
      // Los vendedores (0160) tambien entran a Dashboard, Contactos y Agenda,
      // donde la base solo les deja ver lo suyo, y desde el 11 nov 2026 a
      // Capacitaciones. Debe coincidir con RUTAS_VENDEDOR del menu (sidebar.tsx).
      if (membership?.role === "agent" && !pathname.startsWith("/dashboard/inbox")) {
        const rutaDeVendedor =
          pathname === "/dashboard" ||
          pathname.startsWith("/dashboard/contacts") ||
          pathname.startsWith("/dashboard/agenda") ||
          pathname.startsWith("/dashboard/tutoriales");
        const esVendedor = rutaDeVendedor ? !!(await supabase.rpc("soy_vendedor")).data : false;
        if (!esVendedor) {
          const url = request.nextUrl.clone();
          url.pathname = "/dashboard/inbox";
          return NextResponse.redirect(url);
        }
      }
    }
  }

  return supabaseResponse;
}
