import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceId } from "@/lib/workspace";
import { cargarCuenta, type Cuenta } from "@/lib/dashboard/datos";

const ESTADO: Record<Cuenta["estado"], { etiqueta: string; texto: string; fondo: string; punto: string }> = {
  activo: { etiqueta: "ACTIVO", texto: "text-dash-green-text", fondo: "bg-dash-green-13", punto: "bg-dash-green" },
  por_vencer: { etiqueta: "POR VENCER", texto: "text-dash-amber", fondo: "bg-[rgba(234,179,8,0.13)]", punto: "bg-dash-amber" },
  vencido: { etiqueta: "VENCIDO", texto: "text-dash-red", fondo: "bg-[rgba(248,113,113,0.13)]", punto: "bg-dash-red" },
};

function fechaLarga(iso: string) {
  return new Date(iso).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Bogota",
  });
}

function fechaCorta(iso: string) {
  return new Date(iso)
    .toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" })
    .replace(/ de /g, " ")
    .replace(".", "");
}

/**
 * soloLectura: el vendedor ve el estado pero no entra a Facturacion.
 * compacta: desde 641px se pinta bajita, para que junto con Referidos sume la
 * altura del banner de avisos; en el celular va completa.
 */
export async function EstadoCuenta({
  soloLectura = false,
  compacta = false,
}: { soloLectura?: boolean; compacta?: boolean } = {}) {
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  if (!workspaceId) return null;

  const cuenta = await cargarCuenta(supabase, workspaceId);
  const e = ESTADO[cuenta.estado];

  const restantes = cuenta.diasRestantes;
  const consumidos = restantes !== null ? Math.max(0, cuenta.diasTotales - Math.max(0, restantes)) : 0;
  const pct = Math.min(100, Math.max(0, (consumidos / cuenta.diasTotales) * 100));

  const textoDias =
    restantes === null
      ? "Sin fecha de renovación"
      : restantes < 0
        ? `Venció hace ${Math.abs(restantes)} ${Math.abs(restantes) === 1 ? "día" : "días"}`
        : `${restantes} ${restantes === 1 ? "día" : "días"} para la renovación`;

  return (
    <>
    {compacta && (
      <section
        aria-label="Estado de cuenta"
        className="hidden min-w-0 flex-auto flex-col justify-between gap-2 rounded-[13px] border border-dash-border bg-dash-card px-4 py-2.5 min-[641px]:flex min-[641px]:max-[1279px]:basis-0"
      >
        <header className="flex items-center justify-between gap-2">
          <span className="whitespace-nowrap font-dash-ui text-[13px] font-bold text-dash-text">Estado de cuenta</span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-dash-display text-[15px] font-bold text-dash-text">{cuenta.plan}</span>
            <span className={`whitespace-nowrap rounded-[20px] px-2 py-0.5 font-dash-ui text-[10.5px] font-bold ${e.fondo} ${e.texto}`}>
              {e.etiqueta}
            </span>
          </span>
        </header>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-dash-ui text-[12px] font-semibold text-dash-text">{textoDias}</p>
            {cuenta.fechaRenovacion && (
              <p className="whitespace-nowrap font-dash-ui text-[11.5px] text-dash-text-2">{fechaCorta(cuenta.fechaRenovacion)}</p>
            )}
          </div>
          <div className="mt-1.5 h-[6px] overflow-hidden rounded-[4px] bg-dash-track" aria-hidden>
            <div className={`h-full rounded-[4px] ${e.punto}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        {!soloLectura && (
          <div className="flex gap-2">
            <Link
              href="/dashboard/billing"
              className="flex h-[34px] flex-1 items-center justify-center rounded-[10px] border border-dash-border bg-dash-surface-subtle font-dash-ui text-[12.5px] font-semibold text-dash-text transition-colors duration-150 hover:bg-[rgba(255,255,255,0.09)]"
            >
              Ver facturación
            </Link>
            <Link
              href="/dashboard/billing?renovar=1"
              className="flex h-[34px] flex-1 items-center justify-center rounded-[10px] bg-dash-green font-dash-ui text-[12.5px] font-bold text-dash-on-green transition-colors duration-150 hover:bg-[var(--primary-hover)]"
            >
              Renovar ahora
            </Link>
          </div>
        )}
      </section>
    )}
    <section
      aria-label="Estado de cuenta"
      className={`${compacta ? "min-[641px]:hidden " : ""}flex min-w-0 flex-auto flex-col gap-[14px] rounded-[13px] border border-dash-border bg-dash-card p-[18px]`}
    >
      <header className="flex items-center justify-between">
        <span className="font-dash-ui text-[11.5px] font-semibold uppercase tracking-[.4px] text-dash-text-2">
          Estado de cuenta
        </span>
        <span className={`flex items-center gap-1.5 rounded-[20px] px-2 py-0.5 font-dash-ui text-[11px] font-bold ${e.fondo} ${e.texto}`}>
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${e.punto}`} />
          {e.etiqueta}
        </span>
      </header>

      <div>
        <p className="font-dash-ui text-[11.5px] text-dash-text-2">Plan contratado</p>
        <p className="font-dash-display text-[22px] font-bold tracking-[-.4px] text-dash-text">{cuenta.plan}</p>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <p className="font-dash-ui text-[12.5px] font-semibold text-dash-text">
            {textoDias}
          </p>
          {restantes !== null && (
            <p className="font-dash-ui text-[11.5px] font-medium tabular-nums text-dash-text-3">
              {consumidos} / {cuenta.diasTotales}
            </p>
          )}
        </div>
        <div className="mt-2 h-[7px] overflow-hidden rounded-[4px] bg-dash-track" aria-hidden>
          <div
            className={`h-full rounded-[4px] transition-[width] duration-[400ms] ease-out ${e.punto}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        {cuenta.fechaRenovacion && (
          <p className="mt-2 font-dash-ui text-[11.5px] text-dash-text-3">
            {restantes !== null && restantes < 0 ? "Venció el " : "Renueva el "}
            <span className="font-semibold text-dash-text">{fechaLarga(cuenta.fechaRenovacion)}</span>
          </p>
        )}
      </div>

      {!soloLectura && (
      <div className="mt-auto flex gap-2">
        <Link
          href="/dashboard/billing"
          className="flex-1 rounded-[10px] border border-dash-border bg-dash-surface-subtle p-[10px] text-center font-dash-ui text-[12.5px] font-semibold text-dash-text transition-colors duration-150 hover:bg-[rgba(255,255,255,0.09)]"
        >
          Ver facturación
        </Link>
        <Link
          href="/dashboard/billing?renovar=1"
          className="flex-1 rounded-[10px] bg-dash-green p-[10px] text-center font-dash-ui text-[12.5px] font-bold text-dash-on-green transition-colors duration-150 hover:bg-[var(--primary-hover)]"
        >
          Renovar ahora
        </Link>
      </div>
      )}
    </section>
    </>
  );
}
