"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { actualizarVendedor, cambiarEstadoVenta, convertirEnVendedor, crearVendedor, liquidarVendedores } from "@/app/actions/vendedores";
import type { EstadoVenta } from "@/lib/vendedores/comision";
import { cambiarAccesoDeSoporte } from "@/app/actions/equipo-soporte";

const INPUT =
  "w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary";
const BOTON = "rounded-[9px] bg-primary px-3 py-2 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50";

/** Formulario: vendedor nuevo (usuario nuevo como asesor de tu espacio). */
export function FormNuevoVendedor() {
  const [estado, accion, pendiente] = useActionState(crearVendedor, undefined);
  return (
    <form action={accion} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <input name="nombre" placeholder="Nombre" className={INPUT} required />
      <input name="correo" type="email" placeholder="Correo" className={INPUT} required />
      <input name="clave" type="password" placeholder="Contraseña (mín. 8)" className={INPUT} minLength={8} required />
      <input name="pct" inputMode="decimal" placeholder="Comisión %" defaultValue="20" className={INPUT} required />
      <button type="submit" disabled={pendiente} className={BOTON}>
        {pendiente ? "Creando…" : "Crear vendedor"}
      </button>
      {estado && "error" in estado && <p className="text-xs text-red-400 sm:col-span-2 lg:col-span-5">{estado.error}</p>}
      {estado && "success" in estado && (
        <p className="text-xs text-success sm:col-span-2 lg:col-span-5">
          Vendedor creado. Ya puede entrar con su correo y contraseña; asígnale chats para que venda.
        </p>
      )}
    </form>
  );
}

/** Convertir un asesor que ya existe en tu espacio en vendedor. */
export function ConvertirAsesor({ asesores }: { asesores: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [userId, setUserId] = useState(asesores[0]?.id ?? "");
  const [pct, setPct] = useState("20");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  if (!asesores.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={userId} onChange={(e) => setUserId(e.target.value)} className={`${INPUT} w-auto`}>
        {asesores.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nombre}
          </option>
        ))}
      </select>
      <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className={`${INPUT} w-24`} aria-label="Comisión %" />
      <button
        type="button"
        disabled={pendiente || !userId}
        className={BOTON}
        onClick={() =>
          empezar(async () => {
            const r = await convertirEnVendedor(userId, pct);
            setMensaje(r.error ?? "Listo: ahora es vendedor.");
            router.refresh();
          })
        }
      >
        Convertir en vendedor
      </button>
      {mensaje && <span className="text-xs text-muted">{mensaje}</span>}
    </div>
  );
}

/** Porcentaje y activo/inactivo de un vendedor. */
export function EditarVendedor({ userId, pct, activo }: { userId: string; pct: number; activo: boolean }) {
  const router = useRouter();
  const [valor, setValor] = useState(String(pct));
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const guardar = (cambios: { pct?: string; activo?: boolean }) =>
    empezar(async () => {
      setError(null);
      const r = await actualizarVendedor(userId, cambios);
      setError(r.error ?? null);
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className={`${INPUT} w-20 py-1`} aria-label="Comisión %" />
      <span className="text-xs text-muted">%</span>
      {valor !== String(pct) && (
        <button type="button" disabled={pendiente} onClick={() => guardar({ pct: valor })} className="text-xs font-semibold text-primary">
          Guardar
        </button>
      )}
      <button
        type="button"
        disabled={pendiente}
        onClick={() => guardar({ activo: !activo })}
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${activo ? "bg-success/15 text-success" : "bg-border text-muted"}`}
        title={activo ? "Desactivar: deja de poder registrar ventas" : "Activar"}
      >
        {activo ? "Activo" : "Inactivo"}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

/** Botones de una venta segun su estado. */
export function AccionesVenta({ ventaId, estado }: { ventaId: string; estado: EstadoVenta }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const cambiar = (hacia: EstadoVenta) =>
    empezar(async () => {
      setError(null);
      let nota: string | undefined;
      if (hacia === "pagada") nota = window.prompt("Referencia del pago al vendedor (opcional):") ?? undefined;
      if (hacia === "anulada") {
        const motivo = window.prompt("¿Por qué se anula? (devolución, comprobante falso...)");
        if (motivo === null) return;
        nota = motivo;
      }
      const r = await cambiarEstadoVenta(ventaId, hacia, nota);
      setError(r.error ?? null);
      router.refresh();
    });

  if (estado === "pagada" || estado === "anulada") return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {estado === "pendiente" && (
        <button type="button" disabled={pendiente} onClick={() => cambiar("aprobada")} className="rounded-md bg-success/15 px-2 py-1 text-xs font-semibold text-success">
          Aprobar
        </button>
      )}
      {estado === "aprobada" && (
        <button type="button" disabled={pendiente} onClick={() => cambiar("pagada")} className="rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary">
          Marcar pagada
        </button>
      )}
      <button type="button" disabled={pendiente} onClick={() => cambiar("anulada")} className="rounded-md bg-error/15 px-2 py-1 text-xs font-semibold text-error">
        Anular
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

/**
 * Boton "Liquidar mes" (0193): confirma con el detalle de lo que se va a pagar a
 * cada vendedor y una nota opcional (como se pago). Despues el periodo arranca en cero.
 */
export function LiquidarMes({
  porVendedor,
  totalCents,
  pendientes,
}: {
  porVendedor: { nombre: string; cents: number; licencias: number }[];
  totalCents: number;
  /** Ventas por aprobar: no se liquidan, pasan al periodo siguiente. */
  pendientes: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);
  const [pendiente, startTransition] = useTransition();
  const pesos = (c: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(c / 100);

  function liquidar() {
    setError(null);
    startTransition(async () => {
      const r = await liquidarVendedores(nota);
      if ("error" in r) {
        setError(r.error ?? "No se pudo liquidar.");
        return;
      }
      setHecho(true);
      router.refresh();
    });
  }

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={BOTON}>
        Liquidar mes
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-primary/40 bg-primary/5 p-4 sm:max-w-md">
      {hecho ? (
        <>
          <p className="text-sm font-semibold text-success">Mes liquidado. El conteo arrancó de cero.</p>
          <p className="mt-1 text-xs text-muted">El cierre quedó en «Cierres anteriores».</p>
          <button type="button" onClick={() => { setAbierto(false); setHecho(false); setNota(""); }} className="mt-3 text-xs text-muted hover:text-foreground">
            Cerrar
          </button>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-foreground">Liquidar el mes</p>
          {porVendedor.length === 0 ? (
            <p className="mt-1 text-xs text-muted">No hay comisiones aprobadas por pagar en este periodo.</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-muted">Se marcan como pagadas estas comisiones aprobadas y el periodo arranca en cero:</p>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {porVendedor.map((v) => (
                  <li key={v.nombre} className="flex justify-between gap-3">
                    <span className="text-foreground">
                      {v.nombre} <span className="text-xs text-muted">({v.licencias} {v.licencias === 1 ? "licencia" : "licencias"})</span>
                    </span>
                    <span className="font-semibold text-primary">{pesos(v.cents)}</span>
                  </li>
                ))}
                <li className="mt-1 flex justify-between gap-3 border-t border-border pt-1 font-semibold">
                  <span className="text-foreground">Total a pagar</span>
                  <span className="text-primary">{pesos(totalCents)}</span>
                </li>
              </ul>
            </>
          )}
          {pendientes > 0 && (
            <p className="mt-2 rounded-lg bg-warning/10 p-2 text-xs text-warning">
              {pendientes} {pendientes === 1 ? "venta sigue" : "ventas siguen"} por aprobar: no se liquidan, pasan al periodo siguiente.
            </p>
          )}
          <label className="mt-3 block text-xs text-muted">
            Nota del pago (opcional)
            <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Nequi 30 nov" className={`${INPUT} mt-1`} />
          </label>
          {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={liquidar} disabled={pendiente || porVendedor.length === 0} className={BOTON}>
              {pendiente ? "Liquidando…" : "Confirmar y liquidar"}
            </button>
            <button type="button" onClick={() => setAbierto(false)} className="rounded-[9px] border border-border px-3 py-2 text-[13px] text-foreground hover:bg-surface-hover">
              Cancelar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Acceso de soporte (0195): con el activado, el vendedor ve "Soporte a clientes"
 * y puede entrar en modo soporte al espacio de cualquier cliente (sin
 * facturacion ni usuarios del cliente). Cada entrada queda registrada.
 */
export function AccesoDeSoporte({ userId, activo }: { userId: string; activo: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={pendiente}
        onClick={() =>
          empezar(async () => {
            setError(null);
            const r = await cambiarAccesoDeSoporte(userId, !activo);
            setError(r.error ?? null);
            router.refresh();
          })
        }
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${activo ? "bg-primary/15 text-primary" : "bg-border text-muted"}`}
        title={activo ? "Quitar: deja de poder entrar a los espacios de los clientes" : "Darle acceso de soporte a todos los clientes"}
      >
        {activo ? "Soporte: sí" : "Soporte: no"}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
