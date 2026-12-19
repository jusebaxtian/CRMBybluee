import { useRef, useState, useTransition } from "react";
import { FileText, Download, Check, CheckCheck, AlertCircle, Clock, Reply, ExternalLink, Forward, BadgeDollarSign, Smile } from "lucide-react";
import { reaccionarAMensaje } from "@/app/actions/whatsapp";
import { BarraDeReacciones } from "@/components/inbox/barra-de-reacciones";
import type { ReaccionesDeUnMensaje } from "@/lib/inbox/reacciones";
import { VideoDelChat } from "@/components/inbox/video-del-chat";
import { VoiceMessagePlayer } from "@/components/inbox/voice-message-player";
import { MediaLightbox } from "@/components/inbox/media-lightbox";
import { AVISO_PENDIENTE } from "@/lib/whatsapp/errores";

type MessageButton =
  | { type: "QUICK_REPLY"; id: string; title: string }
  | { type: "URL"; title: string; url: string };

type Message = {
  id: string;
  direction: string;
  body: string | null;
  /** Texto que acompaña a un documento. */
  caption?: string | null;
  status: string;
  message_type: string;
  media_url: string | null;
  media_mime_type: string | null;
  error_detail?: string | null;
  wa_message_id?: string | null;
  context_wa_message_id?: string | null;
  /** Lo escribio la persona desde la app WhatsApp Business del celular (coexistencia). */
  sent_from_app?: boolean | null;
  buttons?: MessageButton[] | null;
  created_at: string;
  /** Cuando WhatsApp confirmo la entrega y la lectura (0185). Los mensajes viejos no lo tienen. */
  entregado_el?: string | null;
  leido_el?: string | null;
};

/**
 * "hoy 2:41 p. m.", "ayer 9:05 a. m." o "21 nov, 4:10 p. m.", en hora de Bogota.
 * Exportada para las pruebas.
 */
export function cuandoCorto(iso: string, ahora: Date = new Date()): string {
  const zona = "America/Bogota";
  const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: zona });
  const fecha = new Date(iso);
  const hora = fecha.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: zona });
  if (dia(fecha) === dia(ahora)) return `hoy ${hora}`;
  if (dia(fecha) === dia(new Date(ahora.getTime() - 86_400_000))) return `ayer ${hora}`;
  return `${fecha.toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: zona })}, ${hora}`;
}

/**
 * Pie de un mensaje enviado con una sola fecha (pedido del 23 nov 2026):
 * "Entregado hoy 7:28 p. m." y, cuando el cliente lo lee, "Visto hoy 7:30 p. m.".
 * Null si WhatsApp aun no confirma nada (o el mensaje es de antes de guardar
 * estas horas): ahi se muestra la hora de envio como siempre.
 */
export function textoDeLectura(m: Pick<Message, "status" | "entregado_el" | "leido_el">, ahora?: Date): string | null {
  if (m.status === "failed") return null;
  if (m.leido_el) return `Visto ${cuandoCorto(m.leido_el, ahora)}`;
  if (m.entregado_el) return `Entregado ${cuandoCorto(m.entregado_el, ahora)}`;
  return null;
}

function StatusTicks({ status, errorDetail }: { status: string; errorDetail?: string | null }) {
  if (status === "failed")
    return (
      <span title={errorDetail || "No se pudo enviar el mensaje."}>
        <AlertCircle size={13} className="text-red-300" />
      </span>
    );
  if (status === "read") return <CheckCheck size={14} className="text-sky-300" />;
  if (status === "delivered") return <CheckCheck size={14} className="opacity-70" />;
  if (status === "sent") return <Check size={14} className="opacity-70" />;
  return <Clock size={12} className="opacity-70" />;
}

// Short one-line summary of any message, used both for the quoted-reply
// preview inside a bubble and for the composer's "replying to" strip.
function summarize(m: Pick<Message, "message_type" | "body">): string {
  if (m.message_type === "image") return m.body || "📷 Foto";
  if (m.message_type === "video") return "🎥 Video";
  if (m.message_type === "audio") return "🎤 Nota de voz";
  if (m.message_type === "document") return m.body || "📄 Documento";
  if (m.message_type === "sticker") return "🩹 Sticker";
  if (m.message_type === "unsupported") return "⚠️ Contenido no compatible";
  if (m.message_type === "reaction") return m.body ? `Reaccionó ${m.body}` : "Reacción";
  if (m.message_type === "button") return m.body ? `🔘 ${m.body}` : "Tocó un botón";
  return m.body || "Mensaje";
}

/**
 * Mensaje citado dentro de la burbuja, como en WhatsApp: quien lo escribio, un
 * resumen y, si era una foto, un video o un sticker, su miniatura a la derecha
 * (antes solo decia "Foto" y no se sabia a cual se referia).
 */
function CitaDelMensaje({ quoted, out }: { quoted: Message | null; out: boolean }) {
  const caja = `mb-1.5 flex items-stretch overflow-hidden rounded border-l-2 text-xs ${
    out ? "border-white/50 bg-white/10 text-white/80" : "border-primary/50 bg-background/60 text-muted"
  }`;

  // La respuesta cita un mensaje que ya no esta en pantalla (mas antiguo que lo cargado).
  if (!quoted) {
    return (
      <div className={caja}>
        <p className="px-2 py-1 italic">↩ Respuesta a un mensaje anterior</p>
      </div>
    );
  }

  const miniatura =
    quoted.media_url && (quoted.message_type === "image" || quoted.message_type === "sticker") ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={quoted.media_url} alt="Imagen citada" className="h-12 w-12 shrink-0 object-cover" />
    ) : quoted.media_url && quoted.message_type === "video" ? (
      <VideoDelChat src={`${quoted.media_url}#t=0.1`} muted playsInline className="h-12 w-12 shrink-0 object-cover" />
    ) : null;

  return (
    <div className={caja}>
      <div className="min-w-0 flex-1 px-2 py-1">
        <p className="font-semibold">{quoted.direction === "out" ? "Tú" : "Cliente"}</p>
        <p className="truncate">{summarize(quoted).slice(0, 80)}</p>
      </div>
      {miniatura}
    </div>
  );
}

const REENVIABLES = new Set(["text", "image", "video", "audio", "document"]);
// Adjuntos con boton de descarga (el documento ya tiene su propio enlace).
const DESCARGABLES = new Set(["image", "video", "audio", "sticker"]);

const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "application/pdf": "pdf",
};

/** Pasa por /api/descargar para que el navegador descargue en vez de abrir. */
function urlDescarga(m: Pick<Message, "media_url" | "media_mime_type" | "message_type" | "body" | "created_at">): string {
  const ext = (m.media_mime_type && EXTENSION[m.media_mime_type]) || m.media_url!.split(".").pop()?.split("?")[0] || "bin";
  const fecha = new Date(m.created_at).toISOString().slice(0, 10);
  const nombre = m.message_type === "document" && m.body ? m.body : `${m.message_type}-${fecha}.${ext}`;
  return `/api/descargar?url=${encodeURIComponent(m.media_url!)}&nombre=${encodeURIComponent(nombre)}`;
}

export function MessageBubble({
  message: m,
  quotedMessage,
  reacciones,
  onReply,
  onForward,
  onRegistrarPago,
  remitente = null,
  avisoDeLaApp = false,
}: {
  message: Message;
  /** Quien lo envio, arriba de la burbuja (solo en el primer mensaje de cada tanda). */
  remitente?: { texto: string; tono: string } | null;
  /** Solo en la ultima tanda escrita desde el celular: recuerda responder desde el CRM. */
  avisoDeLaApp?: boolean;
  quotedMessage?: Message | null;
  /** Reacciones vigentes a ESTE mensaje: la del cliente y la de tu equipo. */
  reacciones?: ReaccionesDeUnMensaje;
  onReply?: (target: { waMessageId: string; preview: string }) => void;
  onForward?: (target: { messageId: string; preview: string }) => void;
  /** Solo el administrador de la plataforma: registrar un comprobante recibido como pago. */
  onRegistrarPago?: (target: { messageId: string; preview: string }) => void;
}) {
  const out = m.direction === "out";

  // Reaccionar (dic 2026): boton de carita o, en el celular, dejar presionado el
  // mensaje, como en WhatsApp. Se pinta al instante y se corrige si Meta falla.
  const [barra, setBarra] = useState(false);
  // Lo que acabas de elegir, atado a la reaccion que habia: cuando llega la del
  // servidor (otra base), manda la del servidor.
  const [miLocal, setMiLocal] = useState<{ base?: string; valor: string | null } | null>(null);
  const [ahora] = useState(() => Date.now());
  const [errorReaccion, setErrorReaccion] = useState<string | null>(null);
  const [enviandoReaccion, iniciarReaccion] = useTransition();
  const presion = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inicioToque = useRef<{ x: number; y: number } | null>(null);
  const puedeReaccionar =
    !out && !!m.wa_message_id && ahora - new Date(m.created_at).getTime() < 30 * 86_400_000;
  const miReaccion =
    miLocal && miLocal.base === reacciones?.equipo ? miLocal.valor : reacciones?.equipo ?? null;
  const emojisVisibles = [reacciones?.cliente, miReaccion].filter((e): e is string => !!e);

  function reaccionar(emoji: string) {
    setBarra(false);
    setErrorReaccion(null);
    setMiLocal({ base: reacciones?.equipo, valor: emoji || null });
    iniciarReaccion(async () => {
      const r = await reaccionarAMensaje({ messageId: m.id, emoji });
      if (r && "error" in r && r.error) {
        setMiLocal(null);
        setErrorReaccion(r.error);
      }
    });
  }

  function cancelarPresion() {
    if (presion.current) clearTimeout(presion.current);
    presion.current = null;
  }
  const toqueLargo = puedeReaccionar
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType !== "touch") return;
          inicioToque.current = { x: e.clientX, y: e.clientY };
          presion.current = setTimeout(() => {
            presion.current = null;
            setErrorReaccion(null);
            setBarra(true);
            navigator.vibrate?.(15);
          }, 450);
        },
        onPointerMove: (e: React.PointerEvent) => {
          const ini = inicioToque.current;
          if (presion.current && ini && (Math.abs(e.clientX - ini.x) > 10 || Math.abs(e.clientY - ini.y) > 10)) {
            cancelarPresion();
          }
        },
        onPointerUp: cancelarPresion,
        onPointerCancel: cancelarPresion,
      }
    : {};

  const time = new Date(m.created_at).toLocaleTimeString("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (m.message_type === "reaction") {
    return (
      <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
        <p className="max-w-[85%] rounded-full border border-border bg-surface px-3 py-1 text-xs italic text-muted sm:max-w-[70%]">
          {out ? "Reaccionaste" : "Reaccionó"} {m.body ? m.body : "(quitó su reacción)"}
          {quotedMessage && <> a &quot;{summarize(quotedMessage).slice(0, 40)}&quot;</>}
        </p>
      </div>
    );
  }

  // Meta no transmite por la API ciertos contenidos (foto/video "ver una
  // vez", encuestas, eventos, estados reenviados): llegan como "unsupported"
  // y antes se pintaban como una burbuja vacia.
  if (m.message_type === "unsupported") {
    return (
      <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
        <div className="max-w-[85%] rounded-[12px] border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground sm:max-w-[70%]">
          <p className="font-semibold">
            {m.error_detail?.startsWith(AVISO_PENDIENTE) ? "⏳ Mensaje pendiente de WhatsApp" : "⚠️ Mensaje que WhatsApp no comparte con el CRM"}
          </p>
          <p className="mt-0.5 text-muted">
            {m.error_detail ??
              'Suele ser una foto o video de "ver una vez", una encuesta, un evento o un estado reenviado. Pídele que lo envíe como mensaje normal.'}
          </p>
          <p className="mt-1 text-[10px] opacity-70">{time}</p>
        </div>
      </div>
    );
  }

  if (m.message_type === "button") {
    return (
      <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
        <p className="flex max-w-[85%] items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs text-primary sm:max-w-[70%]">
          🔘 Tocó: {m.body || "botón"}
        </p>
      </div>
    );
  }

  const canReply = !!m.wa_message_id;
  // Reenviar: texto y adjuntos que sigan disponibles (no plantillas, botones ni reacciones).
  const canForward =
    !!onForward && REENVIABLES.has(m.message_type) && (m.message_type === "text" ? !!m.body : !!m.media_url);
  const botonAccion =
    "shrink-0 rounded-full p-1.5 text-muted opacity-60 hover:bg-surface-hover hover:text-foreground hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100";
  const forwardBtn = canForward && (
    <button
      type="button"
      onClick={() => onForward?.({ messageId: m.id, preview: summarize(m) })}
      title="Reenviar a otro chat"
      aria-label="Reenviar a otro chat"
      className={botonAccion}
    >
      <Forward size={14} />
    </button>
  );

  const pagoBtn = !!onRegistrarPago && !out && ["image", "document"].includes(m.message_type) && (
    <button
      type="button"
      onClick={() => onRegistrarPago?.({ messageId: m.id, preview: summarize(m) })}
      title="Registrar este comprobante como pago"
      className="flex shrink-0 items-center gap-1 self-end rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
    >
      <BadgeDollarSign size={13} />
      Registrar pago
    </button>
  );

  return (
    <div className={`group relative flex items-center gap-1.5 ${out ? "justify-end" : "justify-start"}`}>
      {barra && (
        <div className="absolute bottom-full left-0 z-30 mb-1">
          <BarraDeReacciones
            actual={miReaccion}
            enviando={enviandoReaccion}
            onElegir={reaccionar}
            onCerrar={() => setBarra(false)}
          />
        </div>
      )}
      {errorReaccion && (
        <p role="alert" className="absolute left-0 top-full z-20 mt-1 max-w-[85%] rounded-lg border border-red-400/40 bg-surface px-2 py-1 text-[11px] text-red-400 shadow-lg">
          {errorReaccion}
        </p>
      )}
      {out && forwardBtn}
      {canReply && out && (
        <button
          type="button"
          onClick={() => onReply?.({ waMessageId: m.wa_message_id!, preview: summarize(m) })}
          title="Responder citando este mensaje"
          className={botonAccion}
        >
          <Reply size={14} />
        </button>
      )}
      <div
        {...toqueLargo}
        className={`relative min-w-0 max-w-[85%] rounded-lg px-3 py-2 text-sm sm:max-w-[70%] ${
          out ? "bg-primary text-white" : "bg-surface-hover text-foreground"
        } ${emojisVisibles.length ? "mb-3" : ""}`}
      >
        {remitente && <span className={`mb-0.5 block text-[11.5px] font-bold leading-tight ${remitente.tono}`}>{remitente.texto}</span>}
        {remitente && avisoDeLaApp && (
          <details className="mb-1 text-[11.5px] leading-snug">
            <summary className="cursor-pointer list-none font-semibold text-amber-200 [&::-webkit-details-marker]:hidden">
              🚫 Sin respaldo de la API. Responde siempre desde el CRM
            </summary>
            <p className="mt-1 rounded-md bg-black/25 px-2 py-1.5 text-white">
              Este mensaje salió desde el celular: la IA se pausa en este chat y no queda registrado qué asesor respondió.
            </p>
          </details>
        )}
        {m.context_wa_message_id && <CitaDelMensaje quoted={quotedMessage ?? null} out={out} />}

        {m.message_type === "image" && m.media_url && (
          // El pie de foto ya se muestra como texto justo debajo, asi que
          // repetirlo en el alt lo duplicaba en pantalla cuando la imagen no
          // cargaba, y lo hacia leer dos veces a un lector de pantalla.
          <MediaLightbox src={m.media_url} kind="image" alt="Imagen" />
        )}

        {m.message_type === "sticker" && m.media_url && (
          // Los stickers son webp, a veces animados: <img> los reproduce solo.
          // Van mas pequenos que una foto y sin recorte, porque suelen tener
          // fondo transparente.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.media_url} alt="Sticker" className="h-32 w-32 object-contain" />
        )}

        {m.message_type === "video" && m.media_url && (
          <MediaLightbox src={m.media_url} kind="video" />
        )}

        {m.message_type === "audio" && m.media_url && (
          <VoiceMessagePlayer src={m.media_url} tint={out ? "outbound" : "default"} transcripcion={m.body} />
        )}

        {m.message_type === "document" && m.media_url && (
          <a
            href={urlDescarga(m)}
            className={`mb-1 flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs ${
              out ? "border-white/30" : "border-border"
            }`}
          >
            <FileText size={16} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">{m.body ?? "Documento"}</span>
            <Download size={14} className="shrink-0" />
          </a>
        )}

        {m.body && m.message_type !== "document" && m.message_type !== "audio" && (
          <p className="whitespace-pre-wrap break-words">{m.body}</p>
        )}
        {m.message_type === "document" && m.caption && (
          <p className="whitespace-pre-wrap break-words">{m.caption}</p>
        )}

        {DESCARGABLES.has(m.message_type) && m.media_url && (
          <a
            href={urlDescarga(m)}
            className={`mt-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
              out ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-muted hover:bg-background hover:text-foreground"
            }`}
            title="Descargar adjunto"
          >
            <Download size={12} />
            Descargar
          </a>
        )}

        {m.buttons && m.buttons.length > 0 && (
          <div className={`mt-2 flex flex-col gap-1 border-t pt-2 ${out ? "border-white/25" : "border-border"}`}>
            {m.buttons.map((b, i) =>
              b.type === "URL" ? (
                <a
                  key={i}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium ${
                    out ? "bg-white/15 hover:bg-white/25" : "bg-background hover:bg-surface"
                  }`}
                >
                  <ExternalLink size={12} />
                  {b.title}
                </a>
              ) : (
                <span
                  key={i}
                  className={`flex items-center justify-center rounded-md px-2 py-1.5 text-xs font-medium ${
                    out ? "bg-white/15" : "bg-background"
                  }`}
                >
                  {b.title}
                </span>
              )
            )}
          </div>
        )}

        <p
          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
            out && m.leido_el && m.status !== "failed" ? "font-semibold text-sky-200" : "opacity-70"
          }`}
          title={`Enviado ${cuandoCorto(m.created_at)}`}
        >
          {m.sent_from_app && (
            <span title="Enviado desde el celular" aria-label="Enviado desde el celular">
              📱
            </span>
          )}
          {(out && textoDeLectura(m)) || time}
          {out && <StatusTicks status={m.status} errorDetail={m.error_detail} />}
        </p>

        {/* Tooltips don't work on touch devices — show the reason inline too. */}
        {out && m.status === "failed" && m.error_detail && (
          <p className="mt-1 text-[11px] text-red-200">{m.error_detail}</p>
        )}

        {/* Reacciones como en WhatsApp: el emoji queda pegado a la esquina inferior del mensaje. */}
        {emojisVisibles.length > 0 && (
          <span
            className={`absolute -bottom-3 ${out ? "right-3" : "left-3"} flex items-center gap-0.5 rounded-full border border-border bg-surface px-1.5 py-0.5 text-sm leading-none shadow-sm`}
            title="Reacciones a este mensaje"
          >
            {emojisVisibles.map((e, i) => (
              <span key={i}>{e}</span>
            ))}
          </span>
        )}
      </div>
      {canReply && !out && (
        <button
          type="button"
          onClick={() => onReply?.({ waMessageId: m.wa_message_id!, preview: summarize(m) })}
          title="Responder citando este mensaje"
          className="shrink-0 rounded-full p-1.5 text-muted opacity-60 hover:bg-surface-hover hover:text-foreground hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Reply size={14} />
        </button>
      )}
      {puedeReaccionar && (
        <button
          type="button"
          onClick={() => {
            setErrorReaccion(null);
            setBarra((v) => !v);
          }}
          title="Reaccionar"
          aria-label="Reaccionar"
          aria-expanded={barra}
          className={botonAccion}
        >
          <Smile size={14} />
        </button>
      )}
      {!out && forwardBtn}
      {pagoBtn}
    </div>
  );
}
