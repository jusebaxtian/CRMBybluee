import Link from "next/link";
import { Link2, Pencil, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceId } from "@/lib/workspace";
import { cargarConexiones, type ConexionApi } from "@/lib/dashboard/datos";
import { ConnectWhatsAppButton } from "@/components/whatsapp/connect-whatsapp-button";
import { coexistenciaPermitidaPara } from "@/lib/whatsapp/coexistencia";
import { tutorialDeConexion, type TutorialDeConexion } from "@/lib/tutoriales/conexion";
import { EnlaceTutorialConexion } from "@/components/tutoriales/enlace-tutorial-conexion";

const BOTON_PRIMARIO =
  "inline-flex items-center gap-1.5 rounded-[10px] bg-dash-green px-4 py-[10px] font-dash-ui text-[12.5px] font-bold text-dash-on-green transition-colors duration-150 hover:bg-[var(--primary-hover)] disabled:opacity-50";

const ESTADO: Record<ConexionApi["estado"], { etiqueta: string; texto: string; borde: string; barra: string }> = {
  conectado: { etiqueta: "CONECTADO", texto: "text-dash-green-text", borde: "border-dash-green-28", barra: "bg-dash-green" },
  revision: { etiqueta: "EN REVISIÓN", texto: "text-dash-amber", borde: "border-dash-amber-30", barra: "bg-dash-amber" },
  bloqueado: { etiqueta: "BLOQUEADO", texto: "text-dash-red", borde: "border-dash-red-28", barra: "bg-dash-red" },
};

const CALIDAD: Record<NonNullable<ConexionApi["calidad"]>, { etiqueta: string; barras: number; color: string; texto: string }> = {
  alta: { etiqueta: "Alta", barras: 3, color: "bg-dash-green", texto: "text-dash-green" },
  media: { etiqueta: "Media", barras: 2, color: "bg-dash-amber", texto: "text-dash-amber" },
  baja: { etiqueta: "Baja", barras: 1, color: "bg-dash-red", texto: "text-dash-red" },
};

const ETIQUETA_CONECTAR = (
  <>
    <Link2 size={15} aria-hidden /> Conectar WhatsApp
  </>
);

const REJILLA =
  "grid grid-cols-[repeat(3,minmax(0,1fr))] gap-3 max-[1100px]:grid-cols-[repeat(2,minmax(0,1fr))] max-[700px]:grid-cols-[minmax(0,1fr)]";

function Tarjeta({ c, soloLectura = false }: { c: ConexionApi; soloLectura?: boolean }) {
  const e = ESTADO[c.estado];
  const q = c.calidad ? CALIDAD[c.calidad] : null;

  const detalles = (
    <>
      <dl className="mt-[14px] flex flex-col gap-[9px] border-t border-dash-border-soft pt-[13px]">
        <div className="flex items-center justify-between">
          <dt className="font-dash-ui text-[11.5px] font-medium text-dash-text-2">Calidad</dt>
          <dd className="flex items-center gap-2">
            {c.estado === "revision" && !q ? (
              <span aria-label="Comprobando" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-dash-amber border-t-transparent" />
            ) : (
              <>
                <span className="flex gap-[3px]" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={`h-[5px] w-[14px] rounded-[3px] ${q && i < q.barras ? q.color : "bg-[rgba(255,255,255,0.1)]"}`} />
                  ))}
                </span>
                <span className={`font-dash-ui text-[12px] font-bold ${q?.texto ?? "text-dash-text-3"}`}>{q?.etiqueta ?? "—"}</span>
              </>
            )}
          </dd>
        </div>

        {/* Solo el limite que fija Meta para el numero (sin barra de uso:
            decision del 14 sep 2026). */}
        <div className="flex items-center justify-between">
          <dt className="font-dash-ui text-[11.5px] font-medium text-dash-text-2">Límite diario de Meta</dt>
          <dd className="font-dash-ui text-[12px] font-bold tabular-nums text-dash-text">
            {c.limiteDiario !== null ? `${c.limiteDiario.toLocaleString("es-CO")} conversaciones` : "—"}
          </dd>
        </div>

        <div className="flex items-center justify-between">
          <dt className="whitespace-nowrap font-dash-ui text-[11.5px] font-medium text-dash-text-2">Negocio en Meta</dt>
          <dd
            className={`font-dash-ui text-[11.5px] font-semibold ${
              c.negocioVerificado === null
                ? "text-dash-text-3"
                : c.negocioVerificado === "verificado"
                  ? "text-dash-green-text"
                  : "text-dash-amber"
            }`}
            title="Verificación del negocio dueño de esta cuenta de WhatsApp en Meta"
          >
            {c.negocioVerificado === null
              ? "—"
              : c.negocioVerificado === "verificado"
                ? "Verificado"
                : c.negocioVerificado === "pendiente"
                  ? "En revisión"
                  : "Sin verificar"}
          </dd>
        </div>

        {c.modo === "coexistencia" && (
          <div className="flex items-center justify-between gap-3">
            <dt className="whitespace-nowrap font-dash-ui text-[11.5px] font-medium text-dash-text-2">Modo</dt>
            <dd
              className="min-w-0 text-right font-dash-ui text-[11.5px] font-semibold text-dash-green-text"
              title="El número sigue activo en la app WhatsApp Business del celular y también en el CRM."
            >
              Coexistencia{c.sincronizacion ? <span className="block font-medium text-dash-text-3">{c.sincronizacion}</span> : null}
            </dd>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <dt className="whitespace-nowrap font-dash-ui text-[11.5px] font-medium text-dash-text-2">Portafolio comercial</dt>
          <dd
            className={`min-w-0 truncate text-right font-dash-ui text-[11.5px] font-semibold ${c.portafolio ? "text-dash-text" : "text-dash-text-3"}`}
            title={c.portafolio ?? "Meta no entregó el nombre del portafolio de esta cuenta."}
          >
            {c.portafolio ?? "—"}
          </dd>
        </div>
      </dl>

      {!soloLectura && (
      <Link
        href="/dashboard/settings?tab=whatsapp"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-[9px] border border-dash-border py-[7px] font-dash-ui text-[12px] font-semibold text-dash-green-text transition-colors hover:bg-dash-green-7"
      >
        <Pencil size={12} />
        Editar información de la API
      </Link>
      )}
    </>
  );
  const nombre = [c.etiqueta, c.nombreParaMostrar].filter(Boolean).join(" · ") || "Sin etiqueta";

  return (
    <>
    {/* Celular: una linea por numero; los datos completos se abren al tocar. */}
    <details className={`group rounded-[13px] border bg-dash-card-nested min-[701px]:hidden ${e.borde}`}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${e.barra}`} />
        <span className="min-w-0 flex-1">
          <span className="block font-dash-display text-[16px] font-bold text-dash-text">{c.numero}</span>
          <span className="block truncate font-dash-ui text-[11.5px] text-dash-text-2">
            {c.etiqueta || c.nombreParaMostrar || "Sin etiqueta"}
            {c.estado === "conectado" ? (q ? ` · Calidad ${q.etiqueta.toLowerCase()}` : "") : ` · ${c.estado === "bloqueado" ? "Bloqueado" : "En revisión"}`}
          </span>
        </span>
        <span className="shrink-0 font-dash-ui text-[12px] font-semibold text-dash-green-text">
          <span className="group-open:hidden">Ver detalles</span>
          <span className="hidden group-open:inline">Ocultar</span>
        </span>
      </summary>
      <div className="px-4 pb-4">
        <p className="font-dash-ui text-[11.5px] text-dash-text-3">
          {nombre}
          {c.cuentaRevision !== null &&
            ` · ${c.cuentaRevision === "aprobada" ? "Cuenta aprobada" : c.cuentaRevision === "rechazada" ? "Cuenta rechazada" : "Cuenta en revisión"}`}
        </p>
        {detalles}
      </div>
    </details>
    <article className={`max-[700px]:hidden rounded-[13px] border bg-dash-card-nested p-4 ${e.borde}`} aria-label={`Número ${c.numero}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`whitespace-nowrap font-dash-ui text-[10.5px] font-bold tracking-[.5px] ${e.texto}`}>● {e.etiqueta}</span>
        {c.cuentaRevision !== null && (
          <span
            className={`whitespace-nowrap rounded-[20px] px-2 py-0.5 font-dash-ui text-[10.5px] font-semibold ${
              c.cuentaRevision === "aprobada"
                ? "bg-dash-green-13 text-dash-green-text"
                : c.cuentaRevision === "rechazada"
                  ? "bg-[rgba(248,113,113,0.13)] text-dash-red"
                  : "bg-[rgba(234,179,8,0.13)] text-dash-amber"
            }`}
            title="Revisión de la cuenta de WhatsApp Business en Meta"
          >
            {c.cuentaRevision === "aprobada" ? "✅ Cuenta aprobada" : c.cuentaRevision === "rechazada" ? "❌ Cuenta rechazada" : "⏳ En revisión"}
          </span>
        )}
      </div>

      <p className="mt-2 font-dash-display text-[19px] font-bold tracking-[-.3px] text-dash-text">{c.numero}</p>
      <p className="font-dash-ui text-[11.5px] text-dash-text-3">
        {nombre}
      </p>

      {detalles}
    </article>
    </>
  );
}

function SlotVacio({ id, n, plan, coexistencia, tutorial }: { id?: string; n: number; plan: string; coexistencia: boolean; tutorial: TutorialDeConexion | null }) {
  return (
    <div id={id} className="flex scroll-mt-20 flex-col items-center justify-center gap-[10px] rounded-[13px] border border-dashed border-[rgba(27,168,74,0.35)] bg-[rgba(27,168,74,0.04)] p-4 text-center">
      <Plus size={22} aria-hidden className="text-dash-green-text" />
      <p className="font-dash-ui text-[13px] font-semibold text-dash-text">Espacio {n} disponible</p>
      <p className="font-dash-ui text-[11.5px] leading-[1.45] text-dash-text-3">{plan}</p>
      <ConnectWhatsAppButton label={ETIQUETA_CONECTAR} askLabel coexistencia={coexistencia} className={BOTON_PRIMARIO} />
      <EnlaceTutorialConexion tutorial={tutorial} />
    </div>
  );
}

/** soloLectura: el vendedor ve los numeros conectados pero no los administra ni conecta. */
export async function Conexiones({ soloLectura = false }: { soloLectura?: boolean } = {}) {
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  if (!workspaceId) return null;

  const { conexiones, maxPermitidoPlan } = await cargarConexiones(supabase, workspaceId);
  const { data: ws } = await supabase.from("workspaces").select("plans(name)").eq("id", workspaceId).maybeSingle();
  const nombrePlan = (ws?.plans as unknown as { name: string } | null)?.name ?? "tu plan";
  const textoPlan = `Tu plan ${nombrePlan} permite hasta ${maxPermitidoPlan} ${maxPermitidoPlan === 1 ? "número" : "números"}`;

  const coexistencia = coexistenciaPermitidaPara(workspaceId);
  const tutorial = soloLectura ? null : await tutorialDeConexion(supabase);

  const contenedor =
    "rounded-[15px] border border-dash-green-20 bg-[linear-gradient(180deg,var(--dash-green-7),rgba(27,168,74,0.02))] p-5";

  if (conexiones.length === 0 && soloLectura) return null;
  if (conexiones.length === 0) {
    return (
      <section
        aria-label="Conectar WhatsApp"
        className="flex flex-col gap-4 rounded-[15px] border-2 border-dash-green bg-dash-green-13 p-[18px] min-[641px]:flex-row min-[641px]:items-center min-[641px]:justify-between min-[641px]:gap-6 min-[641px]:p-6"
      >
        <div className="min-w-0">
          <h2 className="font-dash-display text-[20px] font-bold leading-tight tracking-[-.3px] text-dash-text min-[641px]:text-[23px]">
            Conecta tu WhatsApp para recibir clientes
          </h2>
          <p className="mt-1.5 font-dash-ui text-[13.5px] leading-[1.5] text-dash-text">
            Hasta conectarlo no entran mensajes al CRM. {textoPlan}.
          </p>
        </div>
        <div className="flex flex-col items-center gap-3 min-[641px]:max-w-[320px] min-[641px]:shrink-0">
          <ConnectWhatsAppButton
            label={ETIQUETA_CONECTAR}
            coexistencia={coexistencia}
            className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-dash-green px-[26px] py-[15px] font-dash-ui text-[15px] font-bold text-dash-on-green transition-colors duration-150 hover:bg-[var(--primary-hover)] disabled:opacity-50"
          />
          <EnlaceTutorialConexion tutorial={tutorial} texto="Mira cómo conectar tu número" />
        </div>
      </section>
    );
  }

  const libres = Math.max(0, maxPermitidoPlan - conexiones.length);

  return (
    <section aria-label="Conexiones de WhatsApp API" className={contenedor}>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-dash-display text-[17px] font-bold tracking-[-.2px] text-dash-text">Conexiones de WhatsApp API</h2>
          <p className="font-dash-ui text-[12px] text-dash-text-2">
            {conexiones.length} de {maxPermitidoPlan} {maxPermitidoPlan === 1 ? "número conectado" : "números conectados"} a la API oficial de Meta
          </p>
        </div>
        {!soloLectura && (
        <Link
          href="/dashboard/settings"
          className="rounded-[10px] border border-[rgba(27,168,74,0.3)] px-[14px] py-2 font-dash-ui text-[12px] font-semibold text-dash-green-text transition-colors duration-150 hover:bg-dash-green-13"
        >
          Administrar
        </Link>
        )}
      </header>

      <div className={REJILLA}>
        {conexiones.map((c) => (
          <Tarjeta key={c.id} c={c} soloLectura={soloLectura} />
        ))}
        {!soloLectura && Array.from({ length: libres }, (_, i) => (
          <SlotVacio key={`libre-${i}`} id={i === 0 ? "espacio-libre" : undefined} n={conexiones.length + i + 1} plan={textoPlan} coexistencia={coexistencia} tutorial={tutorial} />
        ))}
      </div>
    </section>
  );
}
