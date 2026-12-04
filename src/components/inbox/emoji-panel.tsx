"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { CATEGORIAS_DE_EMOJIS, guardarReciente, leerRecientes } from "@/lib/inbox/emojis";

/**
 * Panel de emojis como el de WhatsApp: pestañas por categoria arriba (con
 * "Recientes" primero) y la cuadricula debajo. Lo usan la carita del cuadro
 * de escribir y el "+" de las reacciones.
 *
 * Se cierra con Escape o tocando fuera; quien lo abre decide si se queda
 * abierto despues de elegir (el cuadro de escribir si, la reaccion no).
 */
export function EmojiPanel({
  onElegir,
  onCerrar,
  className = "",
}: {
  onElegir: (emoji: string) => void;
  onCerrar: () => void;
  className?: string;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  // Solo se monta al tocar la carita, nunca en el servidor: se puede leer ya.
  const [recientes, setRecientes] = useState<string[]>(() => leerRecientes());
  const [categoria, setCategoria] = useState<string>(() => (leerRecientes().length ? "recientes" : "caras"));

  useEffect(() => {
    function fuera(e: PointerEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) onCerrar();
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") onCerrar();
    }
    // En el siguiente ciclo: el mismo toque que lo abrio no debe cerrarlo.
    const t = setTimeout(() => document.addEventListener("pointerdown", fuera), 0);
    document.addEventListener("keydown", tecla);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [onCerrar]);

  const pestañas = [
    ...(recientes.length ? [{ clave: "recientes", nombre: "Recientes", icono: null as string | null, emojis: recientes }] : []),
    ...CATEGORIAS_DE_EMOJIS.map((c) => ({ ...c, icono: c.icono as string | null })),
  ];
  const actual = pestañas.find((p) => p.clave === categoria) ?? pestañas[0];

  function elegir(emoji: string) {
    setRecientes(guardarReciente(emoji));
    onElegir(emoji);
  }

  return (
    <div
      ref={raiz}
      role="dialog"
      aria-label="Emojis"
      className={`w-[min(340px,calc(100vw-1rem))] overflow-hidden rounded-[14px] border border-border bg-surface shadow-xl ${className}`}
    >
      <div className="flex gap-0.5 overflow-x-auto border-b border-border p-1.5" role="tablist">
        {pestañas.map((p) => (
          <button
            key={p.clave}
            type="button"
            role="tab"
            aria-selected={p.clave === actual.clave}
            aria-label={p.nombre}
            title={p.nombre}
            onClick={() => setCategoria(p.clave)}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg ${
              p.clave === actual.clave ? "bg-primary/15" : "hover:bg-surface-hover"
            }`}
          >
            {p.icono ?? <Clock size={16} className="text-muted" />}
          </button>
        ))}
      </div>
      <p className="px-3 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted">{actual.nombre}</p>
      <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-1.5">
        {actual.emojis.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => elegir(e)}
            aria-label={e}
            className="flex h-10 w-full items-center justify-center rounded-lg text-[22px] leading-none hover:bg-surface-hover active:scale-90"
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
