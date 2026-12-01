"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, ShieldCheck } from "lucide-react";
import { bloquearIp, desbloquearIp } from "@/app/actions/ips-bloqueadas";

export type IpDelEspacio = { ip: string; fuentes: string; ultima: string | null; bloqueada: boolean };

/**
 * Ficha del cliente: las IP conocidas de la cuenta y su bloqueo (0196). Bloquear
 * una IP impide abrir el CRM desde ella (login, registro y panel), para esta y
 * cualquier otra cuenta. Puede tardar hasta un minuto en aplicar.
 */
export function BloqueoIp({ workspaceId, ips }: { workspaceId: string; ips: IpDelEspacio[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState("");
  const [pendiente, empezar] = useTransition();
  const bloqueadas = ips.filter((i) => i.bloqueada).length;

  const accion = (fn: () => Promise<{ error?: string }>) =>
    empezar(async () => {
      setError(null);
      const r = await fn();
      if (r?.error) setError(r.error);
      router.refresh();
    });

  return (
    <div className="mt-4 border-t border-border pt-4" id="bloqueo-ip">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">IPs de esta cuenta</p>
        {bloqueadas > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400">
            <Ban size={12} /> {bloqueadas} IP bloqueada{bloqueadas === 1 ? "" : "s"}
          </span>
        ) : (
          <span className="text-xs text-muted">Ninguna IP bloqueada</span>
        )}
      </div>
      {ips.length === 0 ? (
        <p className="text-sm text-muted">No hay IPs registradas para esta cuenta.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                <th className="px-4 py-2 font-medium">IP</th>
                <th className="px-4 py-2 font-medium">Visto en</th>
                <th className="px-4 py-2 font-medium">Última vez</th>
                <th className="px-4 py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {ips.map((i) => (
                <tr key={i.ip} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-2 font-mono text-xs text-foreground">{i.ip}</td>
                  <td className="px-4 py-2 text-muted">{i.fuentes}</td>
                  <td className="px-4 py-2 text-muted">
                    {i.ultima ? new Date(i.ultima).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric" }) : "—"}
                  </td>
                  <td className="px-4 py-2">
                    {i.bloqueada ? (
                      <button type="button" disabled={pendiente} onClick={() => accion(() => desbloquearIp(i.ip, workspaceId))} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-surface-hover">
                        <ShieldCheck size={12} /> Bloqueada · Desbloquear
                      </button>
                    ) : (
                      <button type="button" disabled={pendiente} onClick={() => accion(() => bloquearIp(i.ip, workspaceId))} className="inline-flex items-center gap-1 rounded-md border border-red-500/40 px-2 py-1 text-xs font-medium text-red-400 hover:bg-red-500/10">
                        <Ban size={12} /> Bloquear
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (nueva.trim()) accion(async () => { const r = await bloquearIp(nueva, workspaceId); if (!r.error) setNueva(""); return r; });
        }}
      >
        <input id="ip-nueva" value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="Bloquear otra IP" className="w-48 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary" />
        <button type="submit" disabled={pendiente} className="rounded-md bg-red-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500">Bloquear IP</button>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </form>
      <p className="mt-2 text-xs text-muted">Una IP bloqueada no puede abrir el CRM (ni iniciar sesión ni registrarse), sea cual sea la cuenta. El cambio aplica en menos de un minuto.</p>
    </div>
  );
}
