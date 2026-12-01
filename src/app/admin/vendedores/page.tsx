import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlatformAdmin } from "@/lib/admin";
import { cargarVentas } from "@/lib/vendedores/datos";
import { toPublicUrl } from "@/lib/supabase/config";
import { ETIQUETA_ESTADO, resumirVentas } from "@/lib/vendedores/comision";
import { AccesoDeSoporte, AccionesVenta, ConvertirAsesor, EditarVendedor, FormNuevoVendedor, LiquidarMes } from "@/components/admin/vendedores";

export const dynamic = "force-dynamic";

const pesos = (cents: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(cents / 100);
const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" }) : "—";

const ESTILO_ESTADO: Record<string, string> = {
  pendiente: "bg-warning/15 text-warning",
  aprobada: "bg-primary/15 text-primary",
  pagada: "bg-success/15 text-success",
  anulada: "bg-border text-muted",
};

export default async function VendedoresPage({ searchParams }: { searchParams: Promise<{ venta?: string; cierre?: string }> }) {
  const { venta: ventaResaltada, cierre: cierreElegido } = await searchParams;
  const supabase = await createClient();
  if (!(await isPlatformAdmin(supabase))) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const admin = createAdminClient();

  const [{ data: vendedores }, ventas, { data: espacio }, { data: liquidaciones }, { data: liqVendedores }] = await Promise.all([
    admin.from("vendedores").select("user_id, workspace_id, comision_pct, activo, created_at").order("created_at"),
    cargarVentas(admin, { limite: 2000 }),
    admin.from("workspace_members").select("workspace_id").eq("user_id", user?.id ?? "").eq("role", "owner").limit(1).maybeSingle(),
    // Cierres de mes ("Liquidar", 0193).
    admin.from("liquidaciones").select("id, cerrada_el, desde, nota, licencias, vendido_cents, comision_cents").order("cerrada_el", { ascending: false }),
    admin.from("liquidacion_vendedores").select("liquidacion_id, vendedor_id, licencias, vendido_cents, comision_cents"),
  ]);
  const ultimoCierre = (liquidaciones ?? [])[0]?.cerrada_el as string | undefined;
  const aResumible = (x: (typeof ventas)[number]) => ({
    estado: x.estado,
    monto_cents: x.montoCents,
    comision_cents: x.comisionCents,
    created_at: x.creadaEl,
    liquidacion_id: x.liquidacionId,
  });

  // Firmar los comprobantes (bucket privado) para verlos antes de aprobar.
  const firmados = new Map<string, string>();
  await Promise.all(
    ventas
      .filter((v) => v.comprobantePath && v.estado === "pendiente")
      .map(async (v) => {
        const { data } = await admin.storage.from("payment-proofs").createSignedUrl(v.comprobantePath as string, 60 * 10);
        // La URL firmada sale con la base interna del servidor (localhost): hay que
        // pasarla a la publica o el navegador del admin no la puede abrir.
        if (data?.signedUrl) firmados.set(v.id, toPublicUrl(data.signedUrl));
      })
  );

  // Asesores de tu espacio que todavia no son vendedores.
  const ids = new Set((vendedores ?? []).map((v) => v.user_id as string));
  const { data: miembros } = espacio
    ? await admin.from("workspace_members").select("user_id").eq("workspace_id", espacio.workspace_id).eq("role", "agent")
    : { data: [] };
  const asesores: { id: string; nombre: string }[] = [];
  for (const m of (miembros ?? []).filter((x) => !ids.has(x.user_id as string))) {
    const { data: u } = await admin.auth.admin.getUserById(m.user_id as string);
    const meta = u.user?.user_metadata as { full_name?: string } | undefined;
    asesores.push({ id: m.user_id as string, nombre: meta?.full_name?.trim() || u.user?.email || "Asesor" });
  }

  // Acceso de soporte a los clientes (0195), por vendedor.
  const { data: equipoSoporte } = await admin.from("equipo_soporte").select("user_id, activo");
  const conSoporte = new Set((equipoSoporte ?? []).filter((e) => e.activo).map((e) => e.user_id as string));
  const filasVendedores = await Promise.all(
    (vendedores ?? []).map(async (v) => {
      const { data: u } = await admin.auth.admin.getUserById(v.user_id as string);
      const meta = u.user?.user_metadata as { full_name?: string } | undefined;
      const suyas = ventas.filter((x) => x.vendedorId === v.user_id);
      return {
        id: v.user_id as string,
        nombre: meta?.full_name?.trim() || u.user?.email || "Vendedor",
        correo: u.user?.email ?? "",
        pct: Number(v.comision_pct),
        activo: !!v.activo,
        resumen: resumirVentas(suyas.map(aResumible)),
        // Lo que se le pagaria hoy al liquidar: sus aprobadas sin cierre.
        aLiquidar: suyas.filter((x) => x.estado === "aprobada" && !x.liquidacionId),
      };
    })
  );

  const total = resumirVentas(ventas.map(aResumible));
  const porAprobar = ventas.filter((v) => v.estado === "pendiente").length;

  // Las ventas que se listan: las del cierre elegido o las del periodo actual.
  const cierre = cierreElegido ? (liquidaciones ?? []).find((l) => l.id === cierreElegido) ?? null : null;
  const ventasVisibles = cierre ? ventas.filter((v) => v.liquidacionId === cierre.id) : ventas.filter((v) => !v.liquidacionId);
  const nombrePorId = new Map(filasVendedores.map((v) => [v.id, v.nombre]));
  const porVendedorALiquidar = filasVendedores
    .filter((v) => v.aLiquidar.length > 0)
    .map((v) => ({ nombre: v.nombre, licencias: v.aLiquidar.length, cents: v.aLiquidar.reduce((s, x) => s + x.comisionCents, 0) }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Vendedores</h1>
        <p className="mt-1 text-sm text-muted">
          Asesores de tu espacio que venden el CRM. Atienden solo los chats que les asignas y registran la venta con el comprobante.
          Ganan comisión por cada licencia nueva que venden (un cliente puede comprar varias); las renovaciones no dan comisión.
          Tú la apruebas cuando confirmas que el dinero entró: pasa de «Por aprobar» a «Aprobadas, por pagar» y, cuando le pagas al
          vendedor, a «Pagada».
        </p>
      </div>

      <section className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div>
          <p className="text-sm font-medium text-foreground">Periodo actual</p>
          <p className="text-xs text-muted">
            {ultimoCierre ? `Desde el cierre del ${fecha(ultimoCierre)}.` : "Todavía no has liquidado ningún mes."} Al liquidar, lo aprobado se
            marca como pagado, el cierre queda en el historial y el conteo vuelve a cero.
          </p>
        </div>
        <LiquidarMes
          porVendedor={porVendedorALiquidar}
          totalCents={porVendedorALiquidar.reduce((s, v) => s + v.cents, 0)}
          pendientes={ventas.filter((v) => v.estado === "pendiente" && !v.liquidacionId).length}
        />
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { t: "Por aprobar", v: `${porAprobar} · ${pesos(total.pendienteCents)}`, c: "text-warning" },
          { t: "Aprobadas, por pagar (se pagan al liquidar)", v: pesos(total.porCobrarCents), c: "text-primary" },
          { t: "Vendido este periodo", v: `${total.licenciasPeriodo} · ${pesos(total.vendidoPeriodoCents)}`, c: "text-foreground" },
          { t: "Comisiones pagadas (histórico)", v: pesos(total.pagadaCents), c: "text-success" },
        ].map((k) => (
          <div key={k.t} className="rounded-xl border border-border bg-surface p-4">
            <p className="text-xs text-muted">{k.t}</p>
            <p className={`mt-1 text-lg font-semibold ${k.c}`}>{k.v}</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-border bg-surface p-5">
        <p className="mb-3 text-sm font-medium text-foreground">Nuevo vendedor</p>
        <FormNuevoVendedor />
        {asesores.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs text-muted">O convierte en vendedor a un asesor que ya tienes:</p>
            <ConvertirAsesor asesores={asesores} />
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="px-4 py-3 font-medium">Vendedor</th>
              <th className="px-4 py-3 font-medium">Comisión</th>
              <th className="px-4 py-3 font-medium">Licencias (periodo)</th>
              <th className="px-4 py-3 font-medium">Vendido (periodo)</th>
              <th className="px-4 py-3 font-medium">Por aprobar</th>
              <th className="px-4 py-3 font-medium" title="Comisiones que ya aprobaste y aún no le pagas">Por pagar (aprobado)</th>
              <th className="px-4 py-3 font-medium">Pagado (histórico)</th>
            </tr>
          </thead>
          <tbody>
            {filasVendedores.map((v) => (
              <tr key={v.id} className="border-b border-border last:border-b-0">
                <td className="px-4 py-3">
                  <p className="font-medium text-foreground">{v.nombre}</p>
                  <p className="text-xs text-muted">{v.correo}</p>
                </td>
                <td className="px-4 py-3">
                  <EditarVendedor userId={v.id} pct={v.pct} activo={v.activo} />
                  <div className="mt-1.5">
                    <AccesoDeSoporte userId={v.id} activo={conSoporte.has(v.id)} />
                  </div>
                </td>
                <td className="px-4 py-3 text-foreground">
                  {v.resumen.licenciasPeriodo} <span className="text-xs text-muted">({v.resumen.licenciasTotal} en total)</span>
                </td>
                <td className="px-4 py-3 text-foreground">{pesos(v.resumen.vendidoPeriodoCents)}</td>
                <td className="px-4 py-3 text-warning">{pesos(v.resumen.pendienteCents)}</td>
                <td className="px-4 py-3 font-semibold text-primary">{pesos(v.resumen.porCobrarCents)}</td>
                <td className="px-4 py-3 text-success">{pesos(v.resumen.pagadaCents)}</td>
              </tr>
            ))}
            {filasVendedores.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-muted">
                  Todavía no tienes vendedores.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="overflow-x-auto rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
          <p className="text-sm font-medium text-foreground">
            {cierre ? `Ventas del cierre del ${fecha(cierre.cerrada_el as string)}` : "Ventas del periodo actual"}
          </p>
          {cierre && (
            <Link href="/admin/vendedores" className="text-xs text-primary hover:underline">
              Ver el periodo actual
            </Link>
          )}
        </div>
        <table className="mt-2 w-full min-w-[960px] text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="px-4 py-3 font-medium">Fecha</th>
              <th className="px-4 py-3 font-medium">Vendedor</th>
              <th className="px-4 py-3 font-medium">Cliente</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Pagó</th>
              <th className="px-4 py-3 font-medium">Comisión</th>
              <th className="px-4 py-3 font-medium">Licencia</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {ventasVisibles.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-muted">
                  {cierre ? "Este cierre no tiene ventas." : "Todavía no hay ventas en este periodo."}
                </td>
              </tr>
            )}
            {ventasVisibles.map((v) => (
              <tr
                key={v.id}
                id={`venta-${v.id}`}
                className={`border-b border-border align-top last:border-b-0 ${v.id === ventaResaltada ? "bg-warning/10" : ""}`}
              >
                <td className="px-4 py-3 text-muted">{fecha(v.creadaEl)}</td>
                <td className="px-4 py-3 text-foreground">{v.vendedorNombre}</td>
                <td className="px-4 py-3">
                  {v.conversationId ? (
                    <Link href={`/dashboard/inbox/${v.conversationId}`} className="font-medium text-foreground hover:underline">
                      {v.cliente}
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">{v.cliente}</span>
                  )}
                  {v.telefono && <p className="text-xs text-muted">{v.telefono}</p>}
                  {firmados.get(v.id) && (
                    <a href={firmados.get(v.id)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
                      Ver comprobante
                    </a>
                  )}
                </td>
                <td className="px-4 py-3 text-foreground">{v.plan}</td>
                <td className="px-4 py-3 text-foreground">{pesos(v.montoCents)}</td>
                <td className="px-4 py-3 text-foreground">
                  {pesos(v.comisionCents)} <span className="text-xs text-muted">({v.comisionPct}%)</span>
                </td>
                <td className="px-4 py-3 text-xs text-muted">
                  {v.espacio ? (
                    <>
                      <span className="text-foreground">{v.espacio.nombre}</span>
                      <br />
                      {v.espacio.estado === "active" ? `Activa hasta ${fecha(v.espacio.vence)}` : v.espacio.estado}
                    </>
                  ) : v.sinRegistrar ? (
                    "Aún no se registra"
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ESTILO_ESTADO[v.estado]}`}>{ETIQUETA_ESTADO[v.estado]}</span>
                  {v.estado === "pagada" && v.notaPago && <p className="mt-1 text-xs text-muted">{v.notaPago}</p>}
                </td>
                <td className="px-4 py-3">
                  <AccionesVenta ventaId={v.id} estado={v.estado} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Cierres de mes (0193): lo que se liquido, con el detalle por vendedor. */}
      <section className="overflow-x-auto rounded-xl border border-border bg-surface">
        <p className="px-4 pt-4 text-sm font-medium text-foreground">Cierres anteriores</p>
        {(liquidaciones ?? []).length === 0 ? (
          <p className="px-4 pb-4 pt-2 text-sm text-muted">Todavía no has liquidado ningún mes.</p>
        ) : (
          <table className="mt-2 w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="px-4 py-3 font-medium">Cierre</th>
                <th className="px-4 py-3 font-medium">Licencias</th>
                <th className="px-4 py-3 font-medium">Vendido</th>
                <th className="px-4 py-3 font-medium">Comisión pagada</th>
                <th className="px-4 py-3 font-medium">Por vendedor</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {(liquidaciones ?? []).map((l) => {
                const detalle = (liqVendedores ?? []).filter((d) => d.liquidacion_id === l.id);
                return (
                  <tr key={l.id as string} className={`border-b border-border align-top last:border-b-0 ${cierre?.id === l.id ? "bg-primary/5" : ""}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{fecha(l.cerrada_el as string)}</p>
                      <p className="text-xs text-muted">
                        {l.desde ? `Periodo desde ${fecha(l.desde as string)}` : "Primer cierre"}
                        {l.nota ? ` · ${l.nota as string}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-foreground">{Number(l.licencias)}</td>
                    <td className="px-4 py-3 text-foreground">{pesos(Number(l.vendido_cents))}</td>
                    <td className="px-4 py-3 font-semibold text-success">{pesos(Number(l.comision_cents))}</td>
                    <td className="px-4 py-3 text-xs">
                      {detalle.map((d) => (
                        <p key={d.vendedor_id as string} className="text-muted">
                          <span className="text-foreground">{nombrePorId.get(d.vendedor_id as string) ?? "Vendedor"}</span>: {Number(d.licencias)}{" "}
                          {Number(d.licencias) === 1 ? "licencia" : "licencias"} · {pesos(Number(d.comision_cents))}
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/admin/vendedores?cierre=${l.id as string}`} className="text-xs text-primary hover:underline">
                        Ver ventas
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
