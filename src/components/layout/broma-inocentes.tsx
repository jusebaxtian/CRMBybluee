"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Check } from "lucide-react";
import { marcarBromaVista } from "@/app/actions/bromas";

/**
 * Broma del Dia de los Santos Inocentes (28 dic 2026, aprobada por Sebastian).
 * Paso 1: "Tu plataforma ha sido cerrada" durante unos segundos. Paso 2:
 * "¡Caiste!". Es solo una capa encima: la IA, los flujos y los envios siguen
 * funcionando. El servidor decide a quien le toca (dueños y administradores de
 * cuentas al dia, ese dia, una sola vez); `?vista=inocentes` la deja ver para
 * probarla, sin marcarla como vista.
 */

const DURACION_SUSTO_MS = 4000;

/** Un chat abierto: la broma espera a que salga de ahi para no interrumpir una atencion. */
function esChatAbierto(ruta: string) {
  return /^\/dashboard\/inbox\/[^/]+/.test(ruta) && !ruta.startsWith("/dashboard/inbox/mis-ventas");
}

const sinSuscripcion = () => () => {};
function vistaForzada() {
  return new URLSearchParams(window.location.search).get("vista") === "inocentes";
}

export function BromaInocentes({ activa, nombreCuenta }: { activa: boolean; nombreCuenta: string }) {
  const ruta = usePathname();
  const forzada = useSyncExternalStore(sinSuscripcion, vistaForzada, () => false);
  const [caiste, setCaiste] = useState(false);
  const [cerrada, setCerrada] = useState(false);
  const marcada = useRef(false);

  const visible = (activa || forzada) && !cerrada && !esChatAbierto(ruta);
  const paso = caiste ? "caiste" : "susto";

  // Al aparecer de verdad (no en una prueba), deja constancia de inmediato.
  useEffect(() => {
    if (!visible || !activa || forzada || marcada.current) return;
    marcada.current = true;
    void marcarBromaVista();
  }, [visible, activa, forzada]);

  // A los segundos del susto se revela sola.
  useEffect(() => {
    if (!visible || caiste) return;
    const t = setTimeout(() => setCaiste(true), DURACION_SUSTO_MS);
    return () => clearTimeout(t);
  }, [visible, caiste]);

  if (!visible) return null;

  const hoy = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={paso === "susto" ? "Tu plataforma ha sido cerrada" : "¡Caíste! Feliz Día de los Santos Inocentes"}
      className={`marca-oscura fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 backdrop-blur-[3px] ${
        paso === "susto"
          ? "bg-[radial-gradient(60%_50%_at_50%_40%,#5c0f1755,transparent_70%),#020a07e6]"
          : "bg-[radial-gradient(60%_50%_at_50%_35%,#22c55e40,transparent_70%),#04140fe0]"
      }`}
    >
      {paso === "susto" ? (
        <div className="w-full max-w-[430px] rounded-[24px] border border-[#ef444466] bg-[#14090b] px-7 pb-6 pt-7 text-center text-white shadow-[0_30px_80px_#000c,0_0_0_6px_#ef44440f]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/expresion-sorprendido.webp" alt="" className="mx-auto mb-3 h-[96px] drop-shadow-[0_12px_22px_#0008]" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ef444455] bg-[#ef44441f] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.12em] text-[#fca5a5]">
            <i className="h-[7px] w-[7px] rounded-full bg-[#ef4444] shadow-[0_0_8px_#ef4444]" /> Aviso importante
          </span>
          <h2 className="mb-2 mt-3.5 text-[25px] font-extrabold leading-[1.15] tracking-[-.02em]">Tu plataforma ha sido cerrada</h2>
          <p className="mb-4 text-[13.5px] leading-[1.55] text-[#d1d5db]">
            Por decisión de la administración, tu cuenta de Bybluee CRM quedó desactivada a partir de hoy.
          </p>
          <div className="mb-4 rounded-[12px] border border-[#ef444433] bg-[#0c0607] px-3.5 py-2.5 text-left text-[12px] text-[#fca5a5]">
            <div className="flex justify-between gap-3 py-0.5"><span className="text-[#9ca3af]">Cuenta</span><span className="truncate">{nombreCuenta}</span></div>
            <div className="flex justify-between gap-3 py-0.5"><span className="text-[#9ca3af]">Estado</span>Cerrada</div>
            <div className="flex justify-between gap-3 py-0.5"><span className="text-[#9ca3af]">Fecha</span>{hoy}</div>
          </div>
          <div className="flex justify-center gap-2.5">
            <button type="button" onClick={() => setCaiste(true)} className="rounded-full border border-white/15 bg-white/[.08] px-5 py-2.5 text-[13.5px] font-bold text-[#e5e7eb]">
              ¿Por qué?
            </button>
            <button type="button" onClick={() => setCaiste(true)} className="rounded-full bg-[#ef4444] px-5 py-2.5 text-[13.5px] font-bold text-white">
              Contactar soporte
            </button>
          </div>
          <div className="mt-4 h-[3px] overflow-hidden rounded-full bg-white/10">
            <i className="block h-full bg-[#ef4444]" style={{ animation: `broma-barra ${DURACION_SUSTO_MS}ms linear forwards` }} />
          </div>
          <style>{`@keyframes broma-barra { from { width: 0 } to { width: 100% } }`}</style>
        </div>
      ) : (
        <div className="relative w-full max-w-[430px] overflow-hidden rounded-[24px] border border-[#a3e63566] bg-[linear-gradient(160deg,#0b6b4f,#064e3b_60%,#05281d)] px-7 pb-6 pt-7 text-center text-white shadow-[0_30px_80px_#000c,0_0_0_6px_#a3e63514]">
          <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 430 420" preserveAspectRatio="none">
            <rect x="30" y="40" width="10" height="4" rx="2" fill="#a3e635" transform="rotate(30 35 42)" />
            <rect x="380" y="60" width="10" height="4" rx="2" fill="#ffc233" transform="rotate(-25 385 62)" />
            <circle cx="60" cy="140" r="4" fill="#ffc233" />
            <circle cx="370" cy="170" r="3.5" fill="#a3e635" />
            <rect x="395" y="250" width="10" height="4" rx="2" fill="#4ade80" transform="rotate(40 400 252)" />
            <rect x="22" y="300" width="10" height="4" rx="2" fill="#ff4d5e" transform="rotate(-35 27 302)" />
            <circle cx="90" cy="30" r="3" fill="#ff4d5e" />
            <circle cx="330" cy="24" r="3" fill="#4dc3ff" />
            <rect x="200" y="12" width="10" height="4" rx="2" fill="#ffc233" transform="rotate(15 205 14)" />
          </svg>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/expresion-celebrando.webp" alt="" className="relative mx-auto mb-3 h-[96px] drop-shadow-[0_12px_22px_#0008]" />
          <h2 className="relative mb-1.5 text-[30px] font-extrabold tracking-[-.02em]">
            ¡Caíste! <span aria-hidden>😂</span>
          </h2>
          <p className="relative mb-3.5 text-[13.5px] leading-[1.55] text-[#d1fae5]">
            Feliz Día de los Santos Inocentes. Tu plataforma nunca se cerró: todo siguió funcionando mientras leías esto.
          </p>
          <div className="relative mb-5 flex flex-wrap justify-center gap-1.5">
            {["Tus chats", "Tu agente de IA", "Tus seguimientos", "Tus campañas"].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[.06] px-2.5 py-1 text-[11.5px] font-semibold">
                <span className="grid size-3.5 place-items-center rounded-full bg-[#a3e635] text-[#064e3b]">
                  <Check size={9} strokeWidth={3.5} />
                </span>
                {t}
              </span>
            ))}
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => setCerrada(true)}
            className="relative rounded-full bg-[#a3e635] px-6 py-3 text-[14px] font-bold text-[#04140f] shadow-[0_10px_30px_#a3e63555] transition hover:bg-[#b5ee55]"
          >
            Entrar a mi CRM
          </button>
          <p className="relative mt-3 text-[11px] text-[#a7f3d0]">Gracias por estar con nosotros este año 💚 — El equipo de Bybluee</p>
        </div>
      )}
    </div>
  );
}
