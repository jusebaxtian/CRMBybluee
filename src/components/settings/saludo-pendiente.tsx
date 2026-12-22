"use client";

import { useState, useTransition } from "react";
import { Hand } from "lucide-react";
import { guardarSaludoPendiente } from "@/app/actions/saludo-pendiente";
import { LARGO_MAXIMO_SALUDO, SALUDO_PENDIENTE_POR_DEFECTO } from "@/lib/whatsapp/saludo-pendiente-texto";

/**
 * Configuracion -> WhatsApp: saludo cuando el primer mensaje de un cliente llega
 * vacio ("Mensaje pendiente de WhatsApp", 0212). El cliente no se entera: recibe
 * un saludo normal, como si hubiera escrito "Hola".
 */
export function SaludoPendiente({ inicial }: { inicial: { activo: boolean; texto: string } }) {
  const [activo, setActivo] = useState(inicial.activo);
  const [texto, setTexto] = useState(inicial.texto);
  const [aviso, setAviso] = useState<{ error: boolean; texto: string } | null>(null);
  const [guardando, startTransition] = useTransition();

  function guardar(nuevoActivo = activo) {
    setAviso(null);
    startTransition(async () => {
      const r = await guardarSaludoPendiente({ activo: nuevoActivo, texto });
      if ("error" in r) {
        setAviso({ error: true, texto: r.error ?? "No se pudo guardar." });
        return;
      }
      setActivo(nuevoActivo);
      setAviso({ error: false, texto: nuevoActivo ? "Guardado. Saludo encendido." : "Saludo apagado." });
    });
  }

  return (
    <div className="rounded-[13px] border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Hand size={18} className="text-primary" /> Saludo cuando el primer mensaje no carga
          </h2>
          <p className="mt-1 max-w-[62ch] text-xs leading-relaxed text-muted">
            A veces WhatsApp no le entrega al CRM el primer mensaje de un cliente nuevo (en el chat sale “Mensaje pendiente de
            WhatsApp”). Casi siempre llega solo en unos segundos. Si a los <b className="text-foreground">10 segundos</b> sigue sin
            llegar y nadie le ha respondido, se le saluda como si hubiera escrito “Hola”:{" "}
            <b className="text-foreground">la IA, si está encendida en esa línea</b>, o este mensaje. El cliente no se entera de que
            su mensaje no cargó.
          </p>
        </div>
        <button
          type="button"
          onClick={() => guardar(!activo)}
          disabled={guardando}
          aria-pressed={activo}
          aria-label={activo ? "Apagar saludo" : "Encender saludo"}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${activo ? "border-primary bg-primary" : "border-border bg-surface-hover"}`}
        >
          <span className={`absolute left-1 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow-sm transition-transform ${activo ? "translate-x-[18px]" : "translate-x-0"}`} />
        </button>
      </div>

      <label className="mt-4 block text-xs font-medium text-muted">
        Mensaje (cuando la IA no está encendida)
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={LARGO_MAXIMO_SALUDO}
          rows={3}
          placeholder={SALUDO_PENDIENTE_POR_DEFECTO}
          className="mt-1 block w-full max-w-[560px] rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
        />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => guardar()}
          disabled={guardando}
          className="rounded-[9px] border border-border px-4 py-2 text-[13px] font-medium text-foreground hover:bg-surface-hover disabled:opacity-50"
        >
          {guardando ? "Guardando…" : "Guardar saludo"}
        </button>
        <span className="text-[11px] text-muted">Vacío = se usa el saludo de ejemplo. No menciones que el mensaje no cargó.</span>
      </div>
      {aviso && <p className={`mt-3 text-xs ${aviso.error ? "text-red-400" : "text-success"}`}>{aviso.texto}</p>}
    </div>
  );
}
