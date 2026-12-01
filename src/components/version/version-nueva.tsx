"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

/**
 * Despues de cada despliegue, quien tenia el CRM abierto sigue con la version
 * vieja en memoria (1 dic 2026). Esto la detecta comparando la version del
 * navegador con la del servidor (al volver a la pestaña y cada 10 minutos) y
 * ofrece actualizar con un aviso discreto. No recarga a la fuerza: la persona
 * puede estar escribiendo un mensaje. Si un archivo viejo ya no carga, el
 * guardian de recarga del layout recarga solo (ver RECARGA_POR_VERSION).
 */

const CADA_MS = 10 * 60 * 1000;

export function VersionNueva() {
  const [hayNueva, setHayNueva] = useState(false);
  const [oculto, setOculto] = useState(false);

  useEffect(() => {
    const mia = process.env.VERSION_APP;
    if (!mia) return;
    let vivo = true;
    async function revisar() {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (!r.ok) return;
        const { version } = (await r.json()) as { version?: string };
        if (vivo && version && version !== mia) setHayNueva(true);
      } catch {
        // Sin red: se vuelve a intentar despues.
      }
    }
    const iv = setInterval(revisar, CADA_MS);
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    return () => {
      vivo = false;
      clearInterval(iv);
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
    };
  }, []);

  if (!hayNueva || oculto) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-[90] flex w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#22c55e]/40 bg-[#0a231b] px-4 py-3 text-[13px] text-[#ecfdf5] shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#22c55e]/15 text-[#4ade80]">
        <RefreshCw size={15} />
      </span>
      <p className="min-w-0 flex-1 leading-snug">
        <b className="block font-semibold">Hay una versión nueva de Bybluee</b>
        <span className="text-[12px] text-[#9fbfb2]">Actualiza para tener las últimas mejoras.</span>
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 rounded-full bg-[#22c55e] px-3.5 py-1.5 text-[12.5px] font-bold text-[#04140f] hover:bg-[#4ade80]"
      >
        Actualizar
      </button>
      <button type="button" onClick={() => setOculto(true)} aria-label="Cerrar aviso" className="shrink-0 text-[#9fbfb2] hover:text-white">
        <X size={15} />
      </button>
    </div>
  );
}
