"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Target, XCircle } from "lucide-react";
import { conectarComprasMeta } from "@/app/actions/whatsapp";
import { Button } from "@/components/ui/button";

export type CompraEnviada = { id: string; estado: "enviada" | "error"; detalle: string | null; valor_cents: number | null; created_at: string };

/**
 * Reportar compras a Meta Ads (Conversions API para mensajeria, 0197). El
 * conjunto de datos se busca o se crea solo sobre la cuenta de WhatsApp de la
 * linea; aqui se ve si esta conectado y como le fue a cada compra enviada.
 */
export function CtwaDatasetForm({
  datasetId,
  accountId,
  linea,
  compras = [],
}: {
  datasetId: string;
  accountId: string;
  linea?: string | null;
  compras?: CompraEnviada[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function conectar() {
    setPending(true);
    setError(null);
    const r = await conectarComprasMeta(accountId);
    setPending(false);
    if (r?.error) setError(r.error);
    router.refresh();
  }

  const fecha = (iso: string) =>
    new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <div className="rounded-[13px] border border-border bg-surface p-5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Target size={16} className="text-primary" />
        <h3 className="text-sm font-semibold text-foreground">Reportar compras a Meta Ads{linea ? ` · ${linea}` : ""}</h3>
      </div>
      <p className="mb-3 text-xs text-muted">
        Cuando un cliente que llegó por un anuncio &quot;Click to WhatsApp&quot; recibe una etiqueta marcada como &quot;Reportar
        compra&quot;, el CRM le avisa a Meta que ese clic terminó en venta, con el valor de la etiqueta. Así puedes optimizar la
        campaña por compras en el Administrador de anuncios. La conexión con Meta se hace sola con la primera compra.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {datasetId ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-success">
            <CheckCircle2 size={15} /> Conectado a Meta · conjunto de datos {datasetId}
          </span>
        ) : (
          <span className="text-sm text-muted">Todavía sin conectar.</span>
        )}
        <Button onClick={conectar} disabled={pending}>
          {pending ? "Conectando…" : datasetId ? "Revisar conexión" : "Conectar con Meta"}
        </Button>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
      {compras.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-medium text-foreground">Últimas compras enviadas</p>
          <ul className="grid gap-1 text-xs">
            {compras.map((c) => (
              <li key={c.id} className="flex items-start gap-1.5">
                {c.estado === "enviada" ? (
                  <CheckCircle2 size={13} className="mt-px shrink-0 text-success" />
                ) : (
                  <XCircle size={13} className="mt-px shrink-0 text-red-400" />
                )}
                <span className="text-muted">
                  {fecha(c.created_at)} · {c.valor_cents ? `$${(c.valor_cents / 100).toLocaleString("es-CO")}` : "sin valor"} ·{" "}
                  {c.estado === "enviada" ? "Meta la recibió" : `Error: ${c.detalle ?? "sin detalle"}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
