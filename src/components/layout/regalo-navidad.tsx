"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { CalendarCheck, Gift, Loader2, X } from "lucide-react";
import { cuposAsesoriaNavidad, reservarAsesoriaNavidad } from "@/app/actions/asesoria-navidad";
import { ASESORIA_NAVIDAD, etiquetaDeCupo, type Cupo } from "@/lib/temporadas/asesoria-navidad";
import type { ReservaNavidad } from "@/lib/temporadas/asesoria-navidad-servidor";

/**
 * Regalo de Navidad 2026: ventana para agendar 1 hora gratis con el equipo.
 * El servidor decide a quien le toca (dueños y administradores de cuentas con
 * plan de pago, el 23 y el 24 de diciembre, si aun no han agendado). La X la
 * cierra por hoy; al otro dia vuelve a salir mientras no haya agendado.
 * `?vista=navidad` la muestra para probarla (sin poder reservar fuera de fecha).
 */

const CLAVE_CERRADA = "regalo-navidad-cerrado";
const sinSuscripcion = () => () => {};
const hoyBogota = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
function vistaForzada() {
  return new URLSearchParams(window.location.search).get("vista") === "navidad";
}
function cerradaHoy() {
  try {
    return localStorage.getItem(CLAVE_CERRADA) === hoyBogota();
  } catch {
    return false;
  }
}
function esChatAbierto(ruta: string) {
  return /^\/dashboard\/inbox\/[^/]+/.test(ruta) && !ruta.startsWith("/dashboard/inbox/mis-ventas");
}

export function RegaloNavidad({ activa }: { activa: boolean }) {
  const ruta = usePathname();
  const forzada = useSyncExternalStore(sinSuscripcion, vistaForzada, () => false);
  const yaCerrada = useSyncExternalStore(sinSuscripcion, cerradaHoy, () => true);
  const [cerrada, setCerrada] = useState(false);
  const [cupos, setCupos] = useState<Cupo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [reserva, setReserva] = useState<ReservaNavidad | null>(null);

  const visible = (forzada || (activa && !yaCerrada)) && !cerrada && !esChatAbierto(ruta);

  useEffect(() => {
    if (!visible || cupos !== null) return;
    let vivo = true;
    cuposAsesoriaNavidad().then((r) => {
      if (!vivo) return;
      if ("error" in r) setError(r.error);
      else setCupos(r.cupos);
    });
    return () => {
      vivo = false;
    };
  }, [visible, cupos]);

  if (!visible) return null;

  function cerrar() {
    setCerrada(true);
    if (!reserva) {
      try {
        localStorage.setItem(CLAVE_CERRADA, hoyBogota());
      } catch {
        /* sin almacenamiento: vuelve a salir al recargar */
      }
    }
  }

  async function agendar() {
    if (!elegido) return;
    setEnviando(true);
    setError(null);
    const r = await reservarAsesoriaNavidad(elegido);
    setEnviando(false);
    if ("error" in r) {
      setError(r.error);
      // Si el horario se ocupo, se recargan los libres.
      setElegido(null);
      setCupos(null);
      return;
    }
    setReserva(r.reserva);
  }

  // Agrupados por dia, en el orden en que vienen.
  const porDia = new Map<string, Cupo[]>();
  for (const c of cupos ?? []) {
    const { dia } = etiquetaDeCupo(c.inicio);
    porDia.set(dia, [...(porDia.get(dia) ?? []), c]);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reclama tu regalo de Navidad"
      className="marca-oscura fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[radial-gradient(60%_50%_at_50%_30%,#dc262633,transparent_70%),#04140fe0] p-4 backdrop-blur-[3px]"
    >
      <div className="relative w-full max-w-[480px] overflow-hidden rounded-[24px] border border-[#a3e63555] bg-[linear-gradient(160deg,#0b6b4f,#064e3b_60%,#05281d)] px-6 pb-6 pt-7 text-white shadow-[0_30px_80px_#000c,0_0_0_6px_#a3e63514]">
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar"
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
        >
          <X size={16} />
        </button>

        {reserva ? (
          <div className="text-center">
            <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-[#a3e635] text-[#064e3b]">
              <CalendarCheck size={28} />
            </div>
            <h2 className="text-[24px] font-extrabold tracking-[-.02em]">¡Tu asesoría quedó agendada! 🎄</h2>
            <p className="mt-2 text-[14px] leading-[1.55] text-[#d1fae5]">
              Te esperamos el <strong className="text-white">{etiquetaDeCupo(reserva.inicio).dia}</strong> a las{" "}
              <strong className="text-white">{etiquetaDeCupo(reserva.inicio).hora}</strong> (hora Colombia), 1 hora con nuestro equipo de
              ingenieros.
            </p>
            <p className="mt-2 text-[12.5px] text-[#a7f3d0]">
              Enviamos la invitación con el enlace de videollamada a <strong className="text-white">{reserva.email}</strong>.
            </p>
            {reserva.meetUrl && (
              <a
                href={reserva.meetUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-[12.5px] font-semibold text-[#a3e635] underline"
              >
                Enlace de la videollamada
              </a>
            )}
            <div>
              <button
                type="button"
                onClick={cerrar}
                className="mt-5 rounded-full bg-[#a3e635] px-6 py-3 text-[14px] font-bold text-[#04140f] hover:bg-[#b5ee55]"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ffc23355] bg-[#ffc2331f] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.12em] text-[#fde68a]">
                <Gift size={12} /> Regalo de Navidad
              </span>
              <h2 className="mt-3 text-[24px] font-extrabold leading-[1.15] tracking-[-.02em]">
                Reclama tu regalo: 1 hora gratis con nuestro equipo de ingenieros 🎄
              </h2>
              <p className="mt-2 text-[13.5px] leading-[1.55] text-[#d1fae5]">
                Para automatizar tu negocio, resolver tus dudas y revisar contigo los temas de tu plataforma.
              </p>
              <p className="mt-2 text-[13px] text-[#d1fae5]">
                Este servicio tiene un valor de{" "}
                <span className="text-white/70 line-through">${ASESORIA_NAVIDAD.valorCop.toLocaleString("es-CO")}</span>{" "}
                <strong className="text-[#a3e635]">hoy es GRATIS</strong>.
              </p>
            </div>

            <div className="mt-4 rounded-[16px] border border-white/10 bg-black/20 p-3">
              <p className="mb-2 text-[12px] font-semibold text-[#a7f3d0]">Elige tu horario (hora Colombia)</p>
              {cupos === null && !error && (
                <p className="flex items-center gap-2 py-4 text-[13px] text-white/80">
                  <Loader2 size={15} className="animate-spin" /> Buscando horarios libres…
                </p>
              )}
              {cupos !== null && cupos.length === 0 && (
                <p className="py-3 text-[13px] text-white/80">Ya no quedan horarios libres. ¡Gracias por tu interés!</p>
              )}
              <div className="flex max-h-[240px] flex-col gap-2.5 overflow-y-auto pr-1">
                {[...porDia.entries()].map(([dia, lista]) => (
                  <div key={dia}>
                    <p className="mb-1 text-[11.5px] font-bold capitalize text-white/90">{dia}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {lista.map((c) => (
                        <button
                          key={c.inicio}
                          type="button"
                          onClick={() => setElegido(c.inicio)}
                          className={`rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                            elegido === c.inicio
                              ? "border-[#a3e635] bg-[#a3e635] text-[#04140f]"
                              : "border-white/20 bg-white/[.06] text-white hover:bg-white/[.12]"
                          }`}
                        >
                          {etiquetaDeCupo(c.inicio).hora}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {error && <p className="mt-3 rounded-[10px] bg-[#ef444433] px-3 py-2 text-[12.5px] text-[#fecaca]">{error}</p>}

            <button
              type="button"
              onClick={() => void agendar()}
              disabled={!elegido || enviando}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#a3e635] px-6 py-3 text-[14px] font-bold text-[#04140f] shadow-[0_10px_30px_#a3e63555] transition hover:bg-[#b5ee55] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {enviando && <Loader2 size={15} className="animate-spin" />}
              {elegido ? `Agendar ${etiquetaDeCupo(elegido).dia}, ${etiquetaDeCupo(elegido).hora}` : "Elige un horario"}
            </button>
            <p className="mt-2.5 text-center text-[11px] text-[#a7f3d0]">
              Es una sola asesoría por cuenta. La invitación llega al correo con el que creaste tu cuenta.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
