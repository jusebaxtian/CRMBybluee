import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getImpersonatedWorkspaceId, getWorkspaceId } from "@/lib/workspace";
import { rangoDe, cargarAviso, type Periodo } from "@/lib/dashboard/datos";
import { Bloque } from "@/components/dashboard/bloque";
import { Aviso } from "@/components/dashboard/aviso";
import { EstadoCuenta } from "@/components/dashboard/estado-cuenta";
import { Conexiones } from "@/components/dashboard/conexiones";
import { Kpis } from "@/components/dashboard/kpis";
import { TarjetaReferidos } from "@/components/dashboard/tarjeta-referidos";
import { LeadsPorDia } from "@/components/dashboard/leads-por-dia";
import { BienvenidaConectar } from "@/components/dashboard/bienvenida-conectar";
import { Resumen } from "@/components/dashboard/resumen";
import { Etiquetas } from "@/components/dashboard/etiquetas";
import { ResumenVendedor } from "@/components/dashboard/resumen-vendedor";
import { getWorkspaceRole } from "@/lib/workspace";
import {
  EsqueletoTarjeta,
  EsqueletoKpis,
  EsqueletoConexiones,
  EsqueletoFila,
} from "@/components/dashboard/esqueletos";
import { COOKIE_EXPLORAR, faltaConectar } from "@/lib/whatsapp/sin-conexion";
import { coexistenciaPermitidaPara } from "@/lib/whatsapp/coexistencia";
import { cargarReferidos } from "@/lib/referidos/estado";
import { createAdminClient } from "@/lib/supabase/admin";
import { cuentasDeNavidad } from "@/lib/fidelidad/primeros-pasos";
import { PrimerosPasosNavidad } from "@/components/dashboard/primeros-pasos-servidor";
import { tutorialDeConexion } from "@/lib/tutoriales/conexion";

function leerPeriodo(params: Record<string, string | string[] | undefined>): Periodo {
  const desde = typeof params.desde === "string" ? params.desde : null;
  const hasta = typeof params.hasta === "string" ? params.hasta : null;
  if (desde && hasta && /^\d{4}-\d{2}-\d{2}$/.test(desde) && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return { tipo: "rango", desde, hasta };
  }
  // Sin selector en pantalla (decision del 12 sep 2026): los indicadores
  // se calculan sobre los ultimos 7 dias. Los parametros de URL siguen
  // funcionando por si algun dia vuelve.
  const p = typeof params.periodo === "string" ? params.periodo : "7d";
  return { tipo: p === "hoy" || p === "30d" ? p : "7d" };
}

function saludo(): string {
  const hora = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Bogota" }));
  return hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const locked = typeof params.locked === "string" ? params.locked : null;
  const tagsFrom = typeof params.tagsFrom === "string" ? params.tagsFrom : null;
  const tagsTo = typeof params.tagsTo === "string" ? params.tagsTo : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const periodo = leerPeriodo(params);
  const rango = rangoDe(periodo);
  // El grafico de contactos por dia muestra 13 dias (mas barras, mas tupido),
  // independientemente del periodo de los KPIs.
  const ahora = new Date();
  const hoyBogota = ahora.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const hace12 = new Date(ahora.getTime() - 12 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const rangoGrafico = rangoDe({ tipo: "rango", desde: hace12, hasta: hoyBogota });
  const etiquetaPeriodo =
    periodo.tipo === "hoy" ? "ayer" : periodo.tipo === "7d" ? "la semana anterior" : periodo.tipo === "30d" ? "el mes anterior" : "el periodo anterior";

  // Decide la primera fila: sin aviso, Estado de cuenta ocupa todo el ancho.
  const hayAviso = (await cargarAviso(supabase)) !== null;

  // El saludo es al negocio, no a la persona (decision del 22 sep 2026):
  // antes usaba el nombre del usuario y, si no tenia, el correo.
  const workspaceId = await getWorkspaceId(supabase);
  const { data: espacio } = workspaceId
    ? await supabase.from("workspaces").select("name, promo_registro_id, plans(max_whatsapp_numbers)").eq("id", workspaceId).maybeSingle()
    : { data: null };
  const nombre = espacio?.name?.trim() ?? "";
  const fecha = new Date().toLocaleDateString("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Bogota",
  });

  // Vendedor (0160): su propio dashboard, solo con lo suyo. Los indicadores
  // del espacio (de todos los chats) no se le muestran.
  const rol = await getWorkspaceRole(supabase, workspaceId);
  const esVendedor =
    rol === "agent" && !!(await supabase.rpc("soy_vendedor")).data;
  if (esVendedor) {
    return (
      <div className="-m-4 flex flex-col gap-5 bg-dash-bg p-6 font-dash-ui text-dash-text sm:-m-5 sm:px-7">
        <header>
          <h1 className="font-dash-display text-[22px] font-bold tracking-[-.4px] text-dash-text">{saludo()}</h1>
          <p className="mt-0.5 text-[13px] capitalize text-dash-text-2">{fecha}</p>
        </header>
        <div className={hayAviso ? "grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 max-[900px]:grid-cols-[minmax(0,1fr)]" : "grid"}>
          {hayAviso && (
            <Bloque nombre="los avisos">
              <Suspense fallback={<EsqueletoTarjeta />}>
                <Aviso />
              </Suspense>
            </Bloque>
          )}
          <Bloque nombre="el estado de cuenta">
            <Suspense fallback={<EsqueletoTarjeta />}>
              <EstadoCuenta soloLectura />
            </Suspense>
          </Bloque>
        </div>
        <Bloque nombre="tu resumen">
          <Suspense fallback={<EsqueletoKpis />}>
            <ResumenVendedor />
          </Suspense>
        </Bloque>
        <Bloque nombre="las conexiones de WhatsApp">
          <Suspense fallback={<EsqueletoConexiones />}>
            <Conexiones soloLectura />
          </Suspense>
        </Bloque>
      </div>
    );
  }

  // Mes de regalo de Navidad: ve "Tus primeros pasos" hasta que compre o se le termine.
  const navidad =
    workspaceId && espacio?.promo_registro_id && (rol === "owner" || rol === "admin")
      ? ((await cuentasDeNavidad(createAdminClient(), workspaceId))[0] ?? null)
      : null;

  // Cuenta sin WhatsApp conectado: primero se pregunta cual va a conectar.
  // En modo soporte solo sale si se pide, para no tapar la barra de soporte.
  const sinConexion = await faltaConectar(supabase, workspaceId, rol);
  if (sinConexion && workspaceId) {
    const enSoporte = (await getImpersonatedWorkspaceId()) === workspaceId;
    const explorando = (await cookies()).get(COOKIE_EXPLORAR)?.value === workspaceId;
    if (params.conectar === "1" || (!explorando && !enSoporte && !locked && !navidad)) {
      const tutorial = await tutorialDeConexion(supabase);
      return (
        <BienvenidaConectar
          workspaceId={workspaceId}
          nombre={nombre}
          coexistencia={coexistenciaPermitidaPara(workspaceId)}
          tutorialId={tutorial?.id ?? null}
        />
      );
    }
  }

  const { count } = workspaceId
    ? await supabase.from("whatsapp_accounts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId)
    : { count: 0 };
  const lineas = count ?? 0;
  const maximo = (espacio?.plans as unknown as { max_whatsapp_numbers: number } | null)?.max_whatsapp_numbers ?? 1;

  // Con la invitacion a referidos, Estado de cuenta va compacto; solo, va completo.
  const hayReferidos =
    !!workspaceId && (rol === "owner" || rol === "admin") && (await cargarReferidos(supabase, workspaceId)).elegible;

  const conexiones = (
    <Bloque nombre="las conexiones de WhatsApp">
      <Suspense fallback={<EsqueletoConexiones />}>
        <Conexiones />
      </Suspense>
    </Bloque>
  );

  return (
    <div className="-m-4 flex flex-col gap-4 bg-dash-bg p-4 font-dash-ui text-dash-text sm:-m-5 sm:gap-[18px] sm:p-6 sm:px-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-dash-display text-[22px] font-bold tracking-[-.4px] text-dash-text min-[641px]:text-[25px]">
            {saludo()}
            {nombre ? `, ${nombre}` : ""}
          </h1>
          <p className="mt-0.5 text-[13px] text-dash-text-2 first-letter:uppercase">{fecha}</p>
        </div>
        {lineas > 0 && (
          <div className="flex gap-2.5 max-[640px]:w-full">
            <span className="flex items-center justify-center gap-2 rounded-[11px] border border-dash-green-28 bg-dash-green-13 px-3.5 py-2.5 text-[12.5px] font-bold max-[640px]:flex-1">
              <span aria-hidden className="h-2 w-2 rounded-full bg-dash-green" />
              {lineas} {lineas === 1 ? "línea conectada" : "líneas conectadas"}
            </span>
            {lineas < maximo && (
              <a
                href="#espacio-libre"
                className="flex items-center justify-center gap-2 rounded-[11px] border border-dashed border-dash-green px-3.5 py-2.5 text-[12.5px] font-bold text-dash-green-text transition-colors hover:bg-dash-green-7 max-[640px]:flex-1"
              >
                <Plus size={14} aria-hidden /> Conectar otra línea
              </a>
            )}
          </div>
        )}
      </header>

      {locked && (
        <div className="rounded-[13px] border border-dash-amber-30 bg-[rgba(234,179,8,0.08)] p-4 text-[13px] text-dash-amber">
          El módulo &quot;{locked}&quot; no está incluido en tu plan actual. Contacta a soporte para activarlo.
        </div>
      )}

      {navidad && (
        <Bloque nombre="los primeros pasos">
          <Suspense fallback={<EsqueletoTarjeta alto="min-h-[300px]" />}>
            <PrimerosPasosNavidad cuenta={navidad} />
          </Suspense>
        </Bloque>
      )}

      {/* Los primeros pasos ya traen el boton de conectar. */}
      {lineas === 0 && !navidad && conexiones}

      {/* Avisos con Estado de cuenta + Referidos al lado, que juntos suman la
          altura del banner. Debajo, las conexiones; en pantallas angostas las
          conexiones van antes que la cuenta. */}
      <div className={`grid gap-[14px] ${hayAviso ? "min-[1280px]:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]" : ""}`}>
        {hayAviso && (
          <Bloque nombre="los avisos">
            <Suspense fallback={<EsqueletoTarjeta />}>
              <Aviso />
            </Suspense>
          </Bloque>
        )}
        <div
          className={`flex min-w-0 flex-col gap-[14px] min-[641px]:max-[1279px]:flex-row max-[1279px]:order-2 ${
            hayAviso ? "" : "min-[1280px]:flex-row min-[1280px]:[&>*]:basis-0"
          }`}
        >
          <Bloque nombre="el estado de cuenta">
            <Suspense fallback={<EsqueletoTarjeta alto="flex-1 min-h-[126px]" />}>
              <EstadoCuenta compacta={hayReferidos} />
            </Suspense>
          </Bloque>
          {hayReferidos && (
            <Bloque nombre="la invitación a referidos">
              <Suspense fallback={<EsqueletoTarjeta alto="flex-1 min-h-[145px]" />}>
                <TarjetaReferidos />
              </Suspense>
            </Bloque>
          )}
        </div>
        {lineas > 0 && <div className="min-w-0 max-[1279px]:order-1 min-[1280px]:col-span-full">{conexiones}</div>}
      </div>

      <Bloque nombre="los indicadores">
        <Suspense fallback={<EsqueletoKpis />}>
          <Kpis rango={rango} etiquetaPeriodo={etiquetaPeriodo} sinConexion={sinConexion} />
        </Suspense>
      </Bloque>

      <Bloque nombre="el gráfico de contactos">
        <Suspense fallback={<EsqueletoFila alto="h-[262px]" />}>
          <LeadsPorDia rango={rangoGrafico} sinConexion={sinConexion} />
        </Suspense>
      </Bloque>

      <Bloque nombre="el resumen">
        <Suspense fallback={<EsqueletoFila alto="h-[132px]" />}>
          <Resumen rango={rango} />
        </Suspense>
      </Bloque>

      {/* Conserva el filtro tagsFrom/tagsTo. */}
      <Bloque nombre="las etiquetas">
        <Suspense fallback={<EsqueletoFila alto="h-[320px]" />}>
          <Etiquetas creadoDesde={tagsFrom} creadoHasta={tagsTo} />
        </Suspense>
      </Bloque>
    </div>
  );
}
