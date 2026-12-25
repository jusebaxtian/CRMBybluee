import Link from "next/link";
import { Check } from "lucide-react";
import { fechaLarga } from "@/lib/fidelidad/etapas";
import { siguientePaso, type Paso } from "@/lib/fidelidad/primeros-pasos";

export type FilaNavidad = { id: string; nombre: string; vencimiento: string; pasos: Paso[]; chats: number; conversacionId: string | null };

/** En que paso va cada cuenta del regalo de Navidad, para escribirle a la que se quedo. */
export function ClientesNavidad({ filas }: { filas: FilaNavidad[] }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <p className="mb-1 text-sm font-medium text-foreground">🎄 Clientes con el mes de regalo ({filas.length})</p>
      <p className="mb-3 text-xs text-muted">
        En qué paso va cada uno. Salen de esta lista solos cuando compran un plan o se les termina el mes.
      </p>
      {filas.length === 0 ? (
        <p className="text-sm text-muted">Ninguna cuenta está en su mes de regalo.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border text-sm">
          {filas.map((f) => {
            const falta = siguientePaso(f.pasos);
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                <div className="min-w-[180px] flex-1">
                  <Link href={`/admin/workspaces/${f.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                    {f.nombre}
                  </Link>
                  <p className="text-xs text-muted">
                    {falta ? `Le falta: ${falta.titulo.toLowerCase()}` : f.pasos.every((p) => p.hecho) ? "Completó todos los pasos" : "Hizo lo principal; no ha activado IA ni automatizaciones"}
                    {f.chats > 0 ? ` · ${f.chats} ${f.chats === 1 ? "chat" : "chats"}` : ""} · hasta el {fechaLarga(f.vencimiento)}
                  </p>
                </div>
                <div className="flex gap-1">
                  {f.pasos.map((p, i) => (
                    <span
                      key={p.clave}
                      title={`${p.titulo}: ${p.hecho ? "listo" : p.opcional ? "opcional" : "pendiente"}`}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                        p.hecho ? "bg-success/20 text-success" : "bg-border text-muted"
                      }`}
                    >
                      {p.hecho ? <Check size={12} strokeWidth={3} /> : i + 1}
                    </span>
                  ))}
                </div>
                {f.conversacionId ? (
                  <Link href={`/dashboard/inbox/${f.conversacionId}`} className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-surface-hover">
                    Abrir chat
                  </Link>
                ) : (
                  <span className="px-2.5 text-xs text-muted">Sin chat aún</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
