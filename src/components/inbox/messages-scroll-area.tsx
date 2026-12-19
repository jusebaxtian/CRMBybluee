"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageBubble } from "@/components/inbox/message-bubble";
import { PullToRefresh } from "@/components/ui/pull-to-refresh";
import { reaccionesPorLado } from "@/lib/inbox/reacciones";

type Message = {
  id: string;
  direction: string;
  body: string | null;
  caption?: string | null;
  status: string;
  message_type: string;
  media_url: string | null;
  media_mime_type: string | null;
  error_detail?: string | null;
  wa_message_id?: string | null;
  context_wa_message_id?: string | null;
  sent_from_app?: boolean | null;
  /** Quien lo envio (0165); arriba de la burbuja solo cuando cambia quien escribe. */
  remitente?: { clave: string; texto: string; tono: string } | null;
  buttons?: ({ type: "QUICK_REPLY"; id: string; title: string } | { type: "URL"; title: string; url: string })[] | null;
  created_at: string;
};


/** Dia del mensaje en hora de Colombia, como "2026-09-25". */
function diaDe(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

/**
 * Titulo del dia, como en WhatsApp (decision del 31 oct 2026): "Hoy", "Ayer",
 * el dia de la semana si fue hace menos de una semana ("Miércoles"), y si no
 * la fecha ("15 de octubre"; con el año si es de otro año). Se usa en los
 * separadores y en la fecha fija de arriba.
 */
function tituloDelDia(iso: string): string {
  const dia = diaDe(iso);
  const hoy = diaDe(new Date().toISOString());
  const dias = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";

  const fecha = new Date(iso);
  if (dias < 7) {
    const nombre = fecha.toLocaleDateString("es-CO", { timeZone: "America/Bogota", weekday: "long" });
    return nombre.charAt(0).toUpperCase() + nombre.slice(1);
  }
  const mismoAno = dia.slice(0, 4) === hoy.slice(0, 4);
  return fecha.toLocaleDateString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "long",
    ...(mismoAno ? {} : { year: "numeric" }),
  });
}

/** Cuanto queda visible la fecha fija despues de dejar de mover el chat. */
const FECHA_FIJA_MS = 3000;

/** El primer mensaje cuya parte de abajo queda por debajo de `arriba` (busqueda binaria: pocas mediciones aunque haya cientos). */
function primeroVisible(filas: HTMLElement[], arriba: number): HTMLElement | null {
  let bajo = 0;
  let alto = filas.length - 1;
  let encontrado: HTMLElement | null = null;
  while (bajo <= alto) {
    const medio = (bajo + alto) >> 1;
    if (filas[medio].getBoundingClientRect().bottom > arriba) {
      encontrado = filas[medio];
      alto = medio - 1;
    } else {
      bajo = medio + 1;
    }
  }
  return encontrado;
}

/**
 * Fecha fija arriba, como WhatsApp: al mover el chat muestra el dia de los
 * mensajes que estan arriba en pantalla y se esconde a los 3 s sin moverlo.
 * Tiene su propio estado para que mostrarla o cambiarla no vuelva a pintar los
 * mensajes, y mide como mucho una vez por cuadro de pantalla.
 */
function FechaFija({ suscribir }: { suscribir: (alMover: (contenedor: HTMLDivElement) => void) => () => void }) {
  const [texto, setTexto] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let cuadro = 0;
    let ocultar: ReturnType<typeof setTimeout> | null = null;
    const quitar = suscribir((contenedor) => {
      if (cuadro) return;
      cuadro = requestAnimationFrame(() => {
        cuadro = 0;
        const filas = Array.from(contenedor.querySelectorAll<HTMLElement>("[data-dia]"));
        const el = primeroVisible(filas, contenedor.getBoundingClientRect().top + 8);
        if (el?.dataset.dia) setTexto(tituloDelDia(el.dataset.dia));
        setVisible(true);
        if (ocultar) clearTimeout(ocultar);
        ocultar = setTimeout(() => setVisible(false), FECHA_FIJA_MS);
      });
    });
    return () => {
      quitar();
      if (cuadro) cancelAnimationFrame(cuadro);
      if (ocultar) clearTimeout(ocultar);
    };
  }, [suscribir]);

  if (!texto) return null;
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute left-1/2 top-2 z-10 rounded-[8px] border border-border bg-surface px-3 py-1 text-[11.5px] font-semibold text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.45)] transition-all duration-200 sm:top-3 ${
        visible ? "-translate-x-1/2 translate-y-0 opacity-100" : "-translate-x-1/2 -translate-y-1.5 opacity-0"
      }`}
    >
      {texto}
    </div>
  );
}

/** Un cambio de asesor del chat (migracion 0203), como aviso centrado entre los mensajes. */
export type CambioDeAsesor = {
  id: string;
  de_nombre: string | null;
  a_nombre: string | null;
  a_agente: string | null;
  por_nombre: string | null;
  por_usuario: string | null;
  created_at: string;
};

export function textoDelCambioDeAsesor(c: CambioDeAsesor): string {
  const de = c.de_nombre ?? "un asesor que ya no existe";
  const a = c.a_agente ? (c.a_nombre ?? "un asesor que ya no existe") : "sin asesor";
  const por = c.por_usuario ? `Acción realizada por ${c.por_nombre ?? "un usuario"}` : "Acción automática del sistema";
  return `Estaba asignado a ${de} y pasó a ${a}. ${por}.`;
}

function AvisoDeCambioDeAsesor({ c }: { c: CambioDeAsesor }) {
  const hora = new Date(c.created_at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="flex justify-center px-2">
      <span className="max-w-[90%] rounded-lg border border-border bg-surface px-3 py-1.5 text-center text-[11.5px] leading-snug text-muted shadow-sm">
        🔁 {textoDelCambioDeAsesor(c)} <span className="whitespace-nowrap opacity-70">· {hora}</span>
      </span>
    </div>
  );
}

function SeparadorDeFecha({ iso }: { iso: string }) {
  return (
    <div className="flex items-center justify-center py-1">
      <span className="rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-semibold text-muted shadow-sm">
        {tituloDelDia(iso)}
      </span>
    </div>
  );
}

/**
 * Los cambios de asesor que van justo antes de un mensaje: los posteriores al
 * mensaje anterior y hasta este. Antes del primer mensaje en pantalla van todos
 * los anteriores a el.
 */
export function cambiosAntesDe(cambios: CambioDeAsesor[], desde: string | null, hasta: string): CambioDeAsesor[] {
  const t = Date.parse(hasta);
  const d = desde === null ? null : Date.parse(desde);
  return cambios.filter((c) => {
    const x = Date.parse(c.created_at);
    return x <= t && (d === null || x > d);
  });
}

export function MessagesScrollArea({
  messages,
  cambiosDeAsesor = [],
  hayMasAntiguos,
  onReply,
  onForward,
  onRegistrarPago,
}: {
  messages: Message[];
  /** Cambios de asesor de este chat, de mas viejo a mas nuevo. */
  cambiosDeAsesor?: CambioDeAsesor[];
  hayMasAntiguos?: boolean;
  onReply?: (target: { waMessageId: string; preview: string }) => void;
  onForward?: (target: { messageId: string; preview: string }) => void;
  onRegistrarPago?: (target: { messageId: string; preview: string }) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastMessageId = messages[messages.length - 1]?.id;

  // Looks up the quoted/reacted-to message by wa_message_id so bubbles can
  // show a small preview of what a reply or reaction actually refers to.
  const byWaMessageId = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) {
      if (m.wa_message_id) map.set(m.wa_message_id, m);
    }
    return map;
  }, [messages]);

  // Las reacciones se pintan sobre el mensaje reaccionado, no como filas aparte.
  const reacciones = useMemo(() => reaccionesPorLado(messages), [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
     
  }, [lastMessageId]);

  // El scroll solo le avisa a la fecha fija: este componente no guarda estado
  // del scroll. Antes si lo guardaba y cada movimiento volvia a pintar TODOS los
  // mensajes; en el celular, al escribir (el campo crece, el teclado mueve la
  // pantalla) eso pasaba muchas veces por segundo y el chat se ponia lento.
  const oyentes = useRef(new Set<(contenedor: HTMLDivElement) => void>());
  const suscribir = useCallback((fn: (contenedor: HTMLDivElement) => void) => {
    oyentes.current.add(fn);
    return () => {
      oyentes.current.delete(fn);
    };
  }, []);
  const alMover = useCallback((contenedor: HTMLDivElement) => {
    for (const fn of oyentes.current) fn(contenedor);
  }, []);

  // El nombre de quien escribe sale en el primer mensaje de cada tanda, como en
  // los grupos de WhatsApp: si el anterior es suyo, no se repite.
  const abreTanda = (i: number) => {
    const m = messages[i];
    const anterior = i > 0 ? messages[i - 1] : null;
    return (
      !!m.remitente &&
      (!anterior ||
        diaDe(m.created_at) !== diaDe(anterior.created_at) ||
        anterior.direction !== "out" ||
        anterior.remitente?.clave !== m.remitente.clave)
    );
  };
  // El aviso va solo en la ultima tanda escrita desde el celular: en todas seria ruido.
  const tandaConAviso = messages.findLastIndex((m, i) => m.remitente?.clave === "app" && abreTanda(i));

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <FechaFija suscribir={suscribir} />
    {/* pl-16 reserves a gutter for the floating attach/quick-reply options cluster
        pinned to the left edge (see MessageComposer), so message bubbles never
        render underneath it. */}
    <PullToRefresh onScroll={alMover} className="flex-1 space-y-3 py-3 pl-16 pr-3 sm:py-5 sm:pl-16 sm:pr-5">
      {/* Se dice en pantalla en vez de recortar en silencio: antes la
          conversacion simplemente se quedaba quieta y nadie sabia por que. */}
      {hayMasAntiguos && (
        <p className="pb-1 text-center text-[11px] text-muted">
          Se muestran los mensajes más recientes de esta conversación.
        </p>
      )}
      {messages.map((m, i) => {
        // Un separador cada vez que cambia el dia respecto al mensaje anterior.
        const cambiaDeDia = i === 0 || diaDe(m.created_at) !== diaDe(messages[i - 1].created_at);
        const anterior = i > 0 ? messages[i - 1] : null;
        const reaccionYaPintada =
          m.message_type === "reaction" && !!m.context_wa_message_id && byWaMessageId.has(m.context_wa_message_id);
        // Sin fila ni separador que mostrar: no se deja un hueco vacio entre mensajes.
        if (reaccionYaPintada && !cambiaDeDia && cambiosAntesDe(cambiosDeAsesor, anterior?.created_at ?? null, m.created_at).length === 0) return null;
        return (
          <div key={m.id} data-dia={m.created_at} className="space-y-3">
            {cambiaDeDia && <SeparadorDeFecha iso={m.created_at} />}
            {cambiosAntesDe(cambiosDeAsesor, anterior?.created_at ?? null, m.created_at).map((c) => (
              <AvisoDeCambioDeAsesor key={c.id} c={c} />
            ))}
            {/* Una reaccion cuyo mensaje esta en pantalla ya se ve como emoji sobre el; si el
                mensaje es mas antiguo que lo cargado, se deja la fila de texto como respaldo. */}
            {!reaccionYaPintada && (
              <MessageBubble
                message={m}
                remitente={abreTanda(i) ? m.remitente : null}
                avisoDeLaApp={i === tandaConAviso}
                quotedMessage={m.context_wa_message_id ? byWaMessageId.get(m.context_wa_message_id) ?? null : null}
                reacciones={m.wa_message_id ? reacciones.get(m.wa_message_id) : undefined}
                onReply={onReply}
                onForward={onForward}
                onRegistrarPago={onRegistrarPago}
              />
            )}
          </div>
        );
      })}
      {/* Los cambios posteriores al ultimo mensaje van al final. */}
      {cambiosDeAsesor
        .filter((c) => !messages.length || Date.parse(c.created_at) > Date.parse(messages[messages.length - 1].created_at))
        .map((c) => (
          <AvisoDeCambioDeAsesor key={c.id} c={c} />
        ))}
      <div ref={bottomRef} />
    </PullToRefresh>
    </div>
  );
}
