import { CircleDollarSign, Clock, Flame, PlaySquare, Snowflake, Sun, Trophy, Wifi } from "lucide-react";
import type { Etapa } from "@/lib/fidelidad/etapas";

const EMBUDO = [
  { nombre: "Frío", Icono: Snowflake, clase: "text-info" },
  { nombre: "Tibio", Icono: Sun, clase: "text-warning" },
  { nombre: "Caliente", Icono: Flame, clase: "text-error" },
  { nombre: "Pagó", Icono: Trophy, clase: "text-success" },
];

const DIA_DE: Record<string, number> = { bienvenida: 0 };

/**
 * La ruta de onboarding del plan de fidelidad, dibujada: un paso por etapa con
 * lo que enseña, lo que ofrece y el mensaje como se ve en WhatsApp.
 */
export function RutaOnboarding({
  etapas,
  apagadas,
  estadoMeta,
}: {
  etapas: Etapa[];
  apagadas: string[];
  estadoMeta: Map<string, string> | null;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <p className="text-sm font-medium text-foreground">Ruta de onboarding</p>
      <p className="mt-1 text-xs text-muted">
        Empieza cuando el cliente paga (el lead pasa a Pagó) y dura 18 días, para terminar antes de los avisos de renovación de un plan mensual. Un mensaje por día como máximo; si ese día le toca un aviso
        de vencimiento, gana el aviso.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {EMBUDO.map(({ nombre, Icono, clase }) => (
          <span key={nombre} className="flex items-center gap-2">
            <span className="flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-foreground">
              <Icono size={13} className={clase} />
              {nombre}
            </span>
            <span className="text-muted">→</span>
          </span>
        ))}
        <span className="rounded-lg border border-primary/50 bg-primary/10 px-2.5 py-1 font-medium text-primary">Onboarding</span>
        <span className="text-muted">→</span>
        <span className="rounded-lg border border-border bg-background px-2.5 py-1 text-foreground">Renovación</span>
      </div>

      <ol className="relative mt-5 flex flex-col gap-6 border-l-2 border-border pl-6">
        {etapas.map((e, i) => {
          const apagada = apagadas.includes(e.clave);
          const estado = estadoMeta?.get(e.plantilla);
          const dia = e.dia ?? DIA_DE[e.clave] ?? 0;
          return (
            <li key={e.clave} className={`relative ${apagada ? "opacity-60" : ""}`}>
              <span
                className={`absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${
                  apagada ? "bg-muted" : "bg-primary"
                }`}
              >
                {i + 1}
              </span>
              <div className="grid gap-4 lg:grid-cols-[1fr_330px]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 rounded-full bg-surface-hover px-2.5 py-0.5 text-xs text-muted">
                      <Clock size={12} />
                      {dia === 0 ? "Día 0 · al pagar" : `Día ${dia}`}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{e.titulo.replace(/^Onboarding · día \d+: /, "")}</span>
                    {apagada && <span className="rounded-full bg-border px-2 py-0.5 text-[11px] text-muted">Desmarcada</span>}
                    {e.nueva && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">NUEVA</span>}
                  </div>
                  {e.soloConLinea && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-info">
                      <Wifi size={13} /> Solo si ya conectó su número (si no, le llegan los recordatorios de conexión)
                    </p>
                  )}
                  {e.soloSinLinea && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-warning">
                      <Wifi size={13} /> Solo si todavía no conectó su número
                    </p>
                  )}
                  {(e.videos?.length ?? 0) > 0 && (
                    <div className="mt-3">
                      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">Videos gratis</p>
                      <div className="flex flex-wrap gap-1.5">
                        {e.videos!.map((v) => (
                          <span key={v} className="flex items-center gap-1 rounded-md border border-info/30 bg-info/10 px-2 py-0.5 text-xs text-info">
                            <PlaySquare size={12} />
                            {v}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {(e.ofrece?.length ?? 0) > 0 && (
                    <div className="mt-3">
                      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">Ofrece (de pago)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {e.ofrece!.map((s) => (
                          <span key={s} className="flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs text-warning">
                            <CircleDollarSign size={12} />
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="mt-3 text-xs text-muted">
                    Plantilla <code className="text-foreground">{e.plantilla}</code> · {e.categoria === "UTILITY" ? "Utility" : "Marketing"}
                    {estadoMeta && (
                      <>
                        {" · "}
                        <span className={estado === "APPROVED" ? "text-success" : estado ? "text-warning" : "text-muted"}>
                          {estado === "APPROVED" ? "aprobada en Meta" : estado ? `en Meta: ${estado}` : "por crear en Meta"}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="rounded-xl bg-[#0b141a] p-3">
                  <div className="rounded-lg rounded-tl-none bg-[#005c4b] px-3 py-2 text-[13px] leading-snug text-white shadow">
                    <p className="whitespace-pre-line">{e.cuerpo.replace(/\{\{1\}\}/g, "Carlos").replace(/\{\{2\}\}/g, "Tienda Angelita").replace(/\{\{3\}\}/g, "carlos@tiendaangelita.com")}</p>
                    <p className="mt-1 text-right text-[10px] text-white/60">9:00 a. m.</p>
                  </div>
                  <div className="mt-1 flex flex-col gap-1">
                    {e.botones.map((b) => (
                      <span key={b.text} className="flex items-center justify-center gap-1.5 rounded-lg bg-[#1f2c34] py-1.5 text-[13px] font-medium text-[#53bdeb]">
                        {b.type === "URL" ? "↗ " : "↩ "}
                        {b.text}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
        <li className="relative">
          <span className="absolute -left-[33px] h-4 w-4 rounded-full bg-success" />
          <p className="text-sm font-medium text-foreground">Fin del onboarding</p>
          <p className="text-xs text-muted">Desde aquí siguen los avisos de renovación y, si vence, la recuperación.</p>
        </li>
      </ol>
    </section>
  );
}
