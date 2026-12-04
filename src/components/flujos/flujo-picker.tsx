"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, GitBranch, X } from "lucide-react";
import { meterContactoEnFlujo } from "@/app/actions/flujos";

/**
 * Meter al contacto a un flujo desde la barra flotante del chat (dic 2026),
 * igual que se envia una automatizacion. Misma accion y mismas reglas que el
 * boton del panel de detalles (`MeterEnFlujo`): solo flujos activos con el
 * disparador "Un agente lo mete a mano". Ese panel no existe en el celular,
 * asi que esta es la forma de hacerlo desde ahi.
 *
 * Si el espacio tiene flujos activos pero ninguno acepta entrada manual, el
 * boton se muestra igual y explica que falta: un boton que desaparece sin
 * decir por que parece un error.
 */
export function FlujoPicker({
  contactId,
  conversationId,
  flujos,
  otrosActivos = 0,
}: {
  contactId: string;
  conversationId: string;
  /** Activos con entrada manual. */
  flujos: { id: string; nombre: string }[];
  /** Activos sin entrada manual (solo para explicar por que no aparecen). */
  otrosActivos?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [, startTransition] = useTransition();

  if (flujos.length === 0 && otrosActivos === 0) return null;

  function meter(flujoId: string) {
    setError(null);
    setPendingId(flujoId);
    startTransition(async () => {
      const r = await meterContactoEnFlujo(flujoId, contactId, conversationId);
      setPendingId(null);
      if ("error" in r && r.error) {
        setError(r.error);
        return;
      }
      setOpen(false);
      setListo(true);
      setTimeout(() => setListo(false), 2500);
      router.refresh();
    });
  }

  return (
    <div className="relative">
      {open && (
        <div className="absolute left-full top-1/2 z-20 ml-2 w-64 max-w-[calc(100vw-5rem)] -translate-y-1/2 rounded-[13px] border border-border bg-surface p-2 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Meter a un flujo</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar"
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>

          {flujos.length > 0 ? (
            <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {flujos.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => meter(f.id)}
                  disabled={pendingId !== null}
                  className="rounded-lg px-3 py-2.5 text-left text-sm text-foreground hover:bg-surface-hover disabled:opacity-50"
                >
                  {pendingId === f.id ? "Metiendo..." : f.nombre}
                </button>
              ))}
            </div>
          ) : (
            <p className="px-1 py-1.5 text-[12px] leading-relaxed text-muted">
              Ninguno de tus flujos activos acepta entrada manual. Agrégale el disparador{" "}
              <span className="text-foreground">&quot;Un agente lo mete a mano&quot;</span> en{" "}
              <Link href="/dashboard/flujos" className="font-semibold text-primary hover:underline">
                Flujos
              </Link>
              .
            </p>
          )}

          {flujos.length > 0 && (
            <p className="mt-1 px-1 text-[11px] leading-relaxed text-muted">
              Mientras esté dentro, las automatizaciones y la IA no le responden.
            </p>
          )}
          {error && (
            <p className="mt-1.5 rounded-[8px] border border-red-400/40 bg-red-400/10 px-2 py-1.5 text-[11.5px] leading-relaxed text-foreground">
              {error}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen((v) => !v);
        }}
        title="Meter a un flujo"
        aria-label="Meter a un flujo"
        aria-expanded={open}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${
          open ? "bg-primary text-white" : "text-muted hover:bg-surface-hover hover:text-foreground"
        }`}
      >
        {listo ? <Check size={18} className="text-success" /> : <GitBranch size={18} />}
      </button>
    </div>
  );
}
