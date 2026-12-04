"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { REACCIONES_RAPIDAS } from "@/lib/inbox/emojis";
import { EmojiPanel } from "@/components/inbox/emoji-panel";

/**
 * La barra de reacciones de WhatsApp: los 6 emojis rapidos y un "+" con todos.
 * El que ya pusiste queda marcado; tocarlo otra vez lo quita.
 */
export function BarraDeReacciones({
  actual,
  enviando,
  onElegir,
  onCerrar,
}: {
  /** Tu reaccion vigente en este mensaje, si hay. */
  actual?: string | null;
  enviando: boolean;
  onElegir: (emoji: string) => void;
  onCerrar: () => void;
}) {
  const [todos, setTodos] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const elegir = (e: string) => onElegir(e === actual ? "" : e);

  // Tocar fuera o Escape la cierra (el panel completo trae su propio cierre).
  useEffect(() => {
    if (todos) return;
    function fuera(e: PointerEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) onCerrar();
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") onCerrar();
    }
    const t = setTimeout(() => document.addEventListener("pointerdown", fuera), 0);
    document.addEventListener("keydown", tecla);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [todos, onCerrar]);

  if (todos) {
    // Fijo abajo y centrado: dentro del chat, sobre un mensaje de arriba, se cortaria.
    return (
      <div className="fixed inset-x-0 bottom-28 z-50 flex justify-center px-2">
        <EmojiPanel onElegir={elegir} onCerrar={onCerrar} />
      </div>
    );
  }

  return (
    <div
      ref={raiz}
      role="toolbar"
      aria-label="Reaccionar"
      className="flex items-center gap-0.5 rounded-full border border-border bg-surface p-1 shadow-xl"
    >
      {REACCIONES_RAPIDAS.map((e) => (
        <button
          key={e}
          type="button"
          disabled={enviando}
          onClick={() => elegir(e)}
          aria-label={e === actual ? `Quitar ${e}` : `Reaccionar con ${e}`}
          aria-pressed={e === actual}
          className={`flex h-10 w-10 items-center justify-center rounded-full text-[22px] leading-none transition-transform hover:scale-110 active:scale-90 disabled:opacity-50 ${
            e === actual ? "bg-primary/20" : "hover:bg-surface-hover"
          }`}
        >
          {e}
        </button>
      ))}
      <button
        type="button"
        disabled={enviando}
        onClick={() => setTodos(true)}
        aria-label="Más emojis"
        title="Más emojis"
        className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
      >
        <Plus size={18} />
      </button>
    </div>
  );
}
