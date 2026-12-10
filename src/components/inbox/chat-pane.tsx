"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { MessagesScrollArea, type CambioDeAsesor } from "@/components/inbox/messages-scroll-area";
import { MessageComposer, type MessageComposerHandle } from "@/components/inbox/message-composer";
import { TemplateGatePicker } from "@/components/templates/template-gate-picker";
import { ForwardDialog } from "@/components/inbox/forward-dialog";
import { RegistrarPagoDialog } from "@/components/inbox/registrar-pago-dialog";
import { RecordatorioPicker } from "@/components/inbox/recordatorio-picker";
import { CitaPicker } from "@/components/inbox/cita-picker";
import { useMessageWindow } from "@/lib/use-message-window";
import { cerrarAvisoDelChat } from "@/lib/push/cerrar-avisos";
import { quitarMarcaNoLeidoAlAbrir } from "@/app/actions/conversations";

export type OptimisticMessage = {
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
  buttons?: ({ type: "QUICK_REPLY"; id: string; title: string } | { type: "URL"; title: string; url: string })[] | null;
  created_at: string;
};

type ApprovedTemplate = { id: string; meta_template_name: string; language: string; body_text: string | null };

/** Margen entre el reloj del navegador y el del servidor al comparar horas. */
const MARGEN_RELOJ_MS = 2 * 60 * 1000;

/**
 * ¿Ya llego del servidor el mensaje real de esta copia local? Mismo tipo, y
 * para texto el mismo contenido, guardado despues de que se escribio (con margen
 * por la diferencia de relojes).
 */
export function yaLlegoElReal(copia: OptimisticMessage, reales: OptimisticMessage[]): boolean {
  const desde = Date.parse(copia.created_at) - MARGEN_RELOJ_MS;
  return reales.some(
    (m) =>
      m.direction === "out" &&
      m.message_type === copia.message_type &&
      (copia.message_type !== "text" || (m.body ?? "").trim() === (copia.body ?? "").trim()) &&
      Date.parse(m.created_at) >= desde
  );
}

export function ChatPane({
  conversationId,
  contactId,
  contactName = "",
  messages,
  cambiosDeAsesor = [],
  hayMasAntiguos,
  quickReplies = [],
  automations = [],
  flujos = [],
  otrosFlujosActivos = 0,
  approvedTemplates = [],
  esAdmin = false,
  puedeRegistrarVenta = false,
}: {
  conversationId: string;
  contactId: string;
  contactName?: string;
  messages: OptimisticMessage[];
  /** Historial de cambios de asesor (migracion 0203). */
  cambiosDeAsesor?: CambioDeAsesor[];
  /** La conversacion es mas larga de lo que cabe en pantalla. */
  hayMasAntiguos?: boolean;
  quickReplies?: { id: string; name: string }[];
  automations?: { id: string; name: string }[];
  /** Flujos activos con entrada manual, para meter al contacto desde la barra flotante. */
  flujos?: { id: string; nombre: string }[];
  otrosFlujosActivos?: number;
  approvedTemplates?: ApprovedTemplate[];
  /** Administrador de la plataforma: habilita "Registrar pago" en los comprobantes recibidos. */
  esAdmin?: boolean;
  /** Vendedor en un chat asignado a el: registra la venta con el comprobante. */
  puedeRegistrarVenta?: boolean;
}) {
  const [pending, setPending] = useState<OptimisticMessage[]>([]);
  const [replyingTo, setReplyingTo] = useState<{ waMessageId: string; preview: string } | null>(null);
  const [reenviando, setReenviando] = useState<{ messageId: string; preview: string } | null>(null);
  const [pagoDe, setPagoDe] = useState<{ messageId: string; preview: string } | null>(null);
  const composerRef = useRef<MessageComposerHandle>(null);
  const [dragActive, setDragActive] = useState(false);
  // Counts nested dragenter/dragleave pairs (messages, bubbles, etc. all
  // fire their own) so the overlay doesn't flicker off until the drag
  // actually leaves the whole pane, not just a child element.
  const dragCounter = useRef(0);

  // Once the server list changes (a realtime refresh landed), the message we
  // optimistically added is now included for real — drop the local copy.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPending([]), [messages.length]);

  // Abrir el chat quita la marca manual de "no leido". Solo al abrirlo (cambia
  // el id), no en cada refresco: si no, marcarlo desde la lista con el chat
  // abierto la borraria al instante.
  useEffect(() => {
    void quitarMarcaNoLeidoAlAbrir(conversationId);
  }, [conversationId]);

  // Estoy leyendo este chat: su aviso del celular ya no tiene sentido (ni su "(N)").
  useEffect(() => {
    void cerrarAvisoDelChat(conversationId);
  }, [conversationId, messages.length]);

  // 2 dic 2026: el efecto de arriba solo limpia cuando cambia la CANTIDAD de
  // mensajes, pero el chat carga una ventana de los mas recientes: en un chat
  // largo, al llegar uno nuevo sale el mas viejo, la cantidad no cambia y la
  // copia local quedaba pegada (se veia el mensaje doble, con el reloj). Ahora
  // la copia se esconde en cuanto su mensaje real ya esta en la lista.
  const combined = [...messages, ...pending.filter((p) => !yaLlegoElReal(p, messages))];

  // WhatsApp only allows free-form messages within 24h of the contact's last
  // inbound message — derived from the live message list so it updates the
  // instant a new inbound message arrives via realtime, no reload needed.
  const lastInboundAt = combined
    .filter((m) => m.direction === "in")
    .reduce<string | null>((latest, m) => (!latest || m.created_at > latest ? m.created_at : latest), null);
  const { open: windowOpen } = useMessageWindow(lastInboundAt);

  function handleDragEnter(e: React.DragEvent) {
    if (!windowOpen) return;
    // Only react to actual files being dragged, not text/links.
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    dragCounter.current += 1;
    setDragActive(true);
  }

  function handleDragOver(e: React.DragEvent) {
    if (!windowOpen) return;
    e.preventDefault();
  }

  function handleDragLeave(e: React.DragEvent) {
    if (!windowOpen) return;
    e.preventDefault();
    dragCounter.current = Math.max(0, dragCounter.current - 1);
    if (dragCounter.current === 0) setDragActive(false);
  }

  function handleDrop(e: React.DragEvent) {
    if (!windowOpen) return;
    e.preventDefault();
    dragCounter.current = 0;
    setDragActive(false);
    for (const file of e.dataTransfer.files) {
      composerRef.current?.attachFile(file);
    }
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 border-4 border-dashed border-primary bg-background/90">
          <Paperclip size={28} className="text-primary" />
          <p className="text-sm font-medium text-foreground">Suelta el archivo para adjuntarlo</p>
        </div>
      )}
      <MessagesScrollArea
        messages={combined}
        cambiosDeAsesor={cambiosDeAsesor}
        hayMasAntiguos={hayMasAntiguos}
        onReply={setReplyingTo}
        onForward={setReenviando}
        onRegistrarPago={esAdmin || puedeRegistrarVenta ? setPagoDe : undefined}
      />
      {pagoDe && <RegistrarPagoDialog messageId={pagoDe.messageId} preview={pagoDe.preview} onClose={() => setPagoDe(null)} />}
      {reenviando && (
        <ForwardDialog
          messageId={reenviando.messageId}
          preview={reenviando.preview}
          excludeContactId={contactId}
          onClose={() => setReenviando(null)}
        />
      )}
      {windowOpen ? (
        <MessageComposer
          ref={composerRef}
          conversationId={conversationId}
          contactId={contactId}
          contactName={contactName}
          quickReplies={quickReplies}
          automations={automations}
          flujos={flujos}
          otrosFlujosActivos={otrosFlujosActivos}
          replyingTo={replyingTo}
          onClearReply={() => setReplyingTo(null)}
          onOptimisticSend={(message) => setPending((p) => [...p, message])}
          plantillas={approvedTemplates}
          lastInboundAt={lastInboundAt}
        />
      ) : (
        <div className="relative">
          {/* Fuera de la ventana de 24 h el compositor no se muestra, pero el
              recordatorio ("llamar al cliente") es justo lo que se necesita ahi. */}
          <div className="absolute left-3 top-3 z-30 flex flex-col items-center gap-2 rounded-full border border-border bg-surface p-1.5 shadow-lg">
            <CitaPicker contactId={contactId} contactName={contactName} />
            <RecordatorioPicker
              conversationId={conversationId}
              contactName={contactName}
              plantillas={approvedTemplates}
              lastInboundAt={lastInboundAt}
            />
          </div>
          <TemplateGatePicker conversationId={conversationId} templates={approvedTemplates} />
        </div>
      )}
    </div>
  );
}
