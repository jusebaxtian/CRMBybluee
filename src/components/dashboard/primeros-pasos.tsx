"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, LifeBuoy, Play } from "lucide-react";
import { marcarVideoVisto } from "@/app/actions/primeros-pasos";
import { siguientePaso, type ClavePaso, type Paso } from "@/lib/fidelidad/primeros-pasos";

export type VideoDeInicio = { titulo: string; duracion: string | null; url: string; reproductor: string | null; miniatura: string | null };

const ACCION: Record<Exclude<ClavePaso, "video">, { texto: string; href: string }[]> = {
  conectar: [{ texto: "Conectar", href: "/dashboard?conectar=1" }],
  automatizar: [
    { texto: "Agente de IA", href: "/dashboard/settings?tab=ai" },
    { texto: "Automatizaciones", href: "/dashboard/automations" },
  ],
  responder: [{ texto: "Ir a mis chats", href: "/dashboard/inbox" }],
  campana: [{ texto: "Crear campaña", href: "/dashboard/campaigns" }],
};

const BOTON =
  "shrink-0 rounded-[9px] bg-dash-green px-3 py-1.5 font-dash-ui text-[12px] font-bold text-dash-on-green transition-colors hover:bg-[var(--primary-hover)]";

const BOTON_OPCIONAL =
  "rounded-[9px] border border-dash-green-28 px-2.5 py-1 font-dash-ui text-[12px] font-bold text-dash-green-text transition-colors hover:bg-dash-green-13";

/** Ruta corta del mes de regalo: el video a la izquierda, los cinco pasos a la derecha. */
export function PrimerosPasos({
  pasos,
  video,
  ayuda,
  fin,
}: {
  pasos: Paso[];
  video: VideoDeInicio | null;
  /** Enlace al WhatsApp de soporte, o null si no esta configurado. */
  ayuda: string | null;
  /** "23 de enero de 2027" */
  fin: string;
}) {
  const [viendo, setViendo] = useState(false);
  const [visto, setVisto] = useState(false);
  const lista = pasos.map((p) => (p.clave === "video" && visto ? { ...p, hecho: true } : p));
  const hechos = lista.filter((p) => p.hecho).length;
  const siguiente = siguientePaso(lista)?.clave;
  const conectado = lista.some((p) => p.clave === "conectar" && p.hecho);

  function verVideo() {
    setVisto(true);
    void marcarVideoVisto().catch(() => {});
    if (video?.reproductor) setViendo(true);
    else if (video) window.open(video.url, "_blank", "noopener");
  }

  return (
    <section aria-label="Primeros pasos" className="rounded-[13px] border border-dash-green-28 bg-dash-card p-4 sm:p-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="font-dash-display text-[18px] font-bold tracking-[-.3px] text-dash-text">
            {hechos === lista.length ? "¡Completaste tus primeros pasos!" : siguiente ? "Tus primeros pasos" : "¡Ya hiciste lo principal!"}
          </h2>
          <p className="mt-0.5 font-dash-ui text-[12.5px] text-dash-text-2">Tu mes de regalo va hasta el {fin}.</p>
        </div>
        <p className="font-dash-ui text-[12.5px] font-bold tabular-nums text-dash-green-text">
          {hechos} de {lista.length}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Avance de los primeros pasos"
        aria-valuemin={0}
        aria-valuemax={lista.length}
        aria-valuenow={hechos}
        className="mt-3 h-[6px] overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
      >
        <div className="h-full rounded-full bg-dash-green transition-[width] duration-300" style={{ width: `${(hechos / lista.length) * 100}%` }} />
      </div>

      <div className={`mt-4 grid gap-4 ${video ? "min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : ""}`}>
        {video && (
          <div className="relative aspect-video w-full self-start overflow-hidden rounded-[11px] border border-dash-border bg-black">
            {viendo && video.reproductor ? (
              <iframe
                src={video.reproductor}
                title={video.titulo}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="absolute inset-0 h-full w-full"
              />
            ) : (
              <button type="button" onClick={verVideo} className="group absolute inset-0 text-left" aria-label={`Ver el video: ${video.titulo}`}>
                {video.miniatura && (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura de YouTube
                  <img src={video.miniatura} alt="" className="absolute inset-0 h-full w-full object-cover opacity-75" />
                )}
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-dash-green text-dash-on-green transition-transform group-hover:scale-110">
                    <Play size={22} fill="currentColor" aria-hidden />
                  </span>
                </span>
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-3 pb-2.5 pt-8 font-dash-ui text-[13px] font-bold text-white">
                  Empieza por aquí{video.duracion ? ` · ${video.duracion} min` : ""}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="flex min-w-0 flex-col">
          <ol className="flex flex-col divide-y divide-dash-border-soft">
            {lista.map((p, i) => (
              <li key={p.clave} className="flex min-h-[46px] items-center gap-3 py-2">
                <span
                  aria-hidden
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-dash-ui text-[11.5px] font-bold ${
                    p.hecho
                      ? "bg-dash-green text-dash-on-green"
                      : p.clave === siguiente
                        ? "border border-dash-green text-dash-green-text"
                        : "border border-dash-border text-dash-text-3"
                  }`}
                >
                  {p.hecho ? <Check size={13} strokeWidth={3} /> : i + 1}
                </span>
                <span className={`min-w-0 flex-1 font-dash-ui text-[13.5px] font-semibold ${p.hecho ? "text-dash-text-3" : "text-dash-text"}`}>
                  {p.titulo}
                  {p.hecho && <span className="sr-only"> (listo)</span>}
                  {p.opcional && !p.hecho && <span className="ml-1.5 text-[11.5px] font-medium text-dash-text-3">Opcional</span>}
                  {/* Sin linea conectada no serviria de nada: los botones salen despues. */}
                  {p.opcional && !p.hecho && conectado && p.clave !== "video" && (
                    <span className="mt-1.5 flex flex-wrap gap-2">
                      {ACCION[p.clave].map((a) => (
                        <Link key={a.href} href={a.href} className={BOTON_OPCIONAL}>
                          {a.texto}
                        </Link>
                      ))}
                    </span>
                  )}
                </span>
                {p.clave === siguiente &&
                  (p.clave === "video" ? (
                    <button type="button" onClick={verVideo} className={BOTON}>
                      Ver video
                    </button>
                  ) : (
                    <Link href={ACCION[p.clave][0].href} className={BOTON}>
                      {ACCION[p.clave][0].texto}
                    </Link>
                  ))}
              </li>
            ))}
          </ol>
          {ayuda && (
            <a
              href={ayuda}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center justify-center gap-2 rounded-[10px] border border-dash-border px-4 py-2.5 font-dash-ui text-[12.5px] font-bold text-dash-text transition-colors hover:border-dash-green hover:text-dash-green-text"
            >
              <LifeBuoy size={15} aria-hidden /> ¿Lo hacemos juntos? Pide tu ayuda gratis
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
