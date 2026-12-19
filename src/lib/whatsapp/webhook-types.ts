export type WhatsAppWebhookPayload = {
  object: string;
  entry: {
    id: string;
    changes: {
      field: string;
      value: {
        metadata?: { display_phone_number: string; phone_number_id: string };
        // Coexistencia (numero en la app WhatsApp Business y en la API).
        // Mensajes que el negocio escribio desde su celular.
        message_echoes?: import("@/lib/whatsapp/coexistencia").MensajeDeLaApp[];
        // Historial de chats (hasta 180 dias; el CRM usa 30) y sus errores.
        history?: {
          metadata?: { phase?: number; chunk_order?: number; progress?: number };
          threads?: { id: string; messages?: import("@/lib/whatsapp/coexistencia").MensajeDeLaApp[] }[];
          errors?: { code: number; title?: string; message?: string }[];
        }[];
        // Contactos de la app (altas, cambios y bajas).
        state_sync?: {
          type?: string;
          contact?: { full_name?: string; first_name?: string; phone_number?: string };
          action?: string;
        }[];
        // account_update: p. ej. PARTNER_REMOVED cuando la persona desvincula desde el celular.
        event?: string;
        waba_info?: { waba_id?: string };
        // "user_id" (BSUID) has been present alongside "wa_id" on every
        // inbound contact/message since 2026-03-31 — see BSUID migration
        // notes in the 0025_bsuid_support migration.
        contacts?: { profile?: { name?: string; username?: string }; wa_id?: string; user_id?: string; username?: string }[];
        messages?: {
          from?: string;
          user_id?: string;
          username?: string;
          id: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          image?: { id: string; mime_type: string; caption?: string };
          audio?: { id: string; mime_type: string };
          video?: { id: string; mime_type: string; caption?: string };
          document?: { id: string; mime_type: string; filename?: string; caption?: string };
          // Un sticker llega como adjunto webp propio (animated: true cuando
          // se mueve). No lleva caption.
          sticker?: { id: string; mime_type: string; animated?: boolean };
          // A tap-and-hold reaction (👍/❤️/etc.) on one of our messages.
          // emoji is "" when the customer removed a previously-set reaction.
          reaction?: { message_id: string; emoji: string };
          // Tapping a template's Quick Reply button arrives as type "button".
          button?: { payload: string; text: string };
          // Tapping a session (non-template) interactive button arrives as
          // type "interactive" with button_reply.
          interactive?: {
            type: string;
            button_reply?: { id: string; title: string };
            // Fila elegida de una lista (los horarios de cita del agente de IA).
            list_reply?: { id: string; title: string };
          };
          // Present when the customer replied by swiping/quoting a specific
          // earlier message instead of sending a plain message.
          context?: { from: string; id: string };
          // Present only on the first inbound message of a "Click to
          // WhatsApp" ad conversation — identifies which Meta ad it came from.
          // Meta explica aqui por que no pudo entregar el contenido (tipo
          // "unsupported", o media que no logro descargar). Sin guardarlo, en
          // el chat solo quedaba "contenido no compatible" sin el motivo.
          errors?: { code: number; title?: string; message?: string; error_data?: { details?: string } }[];
          // Tipo real de un mensaje "unsupported" (edit, poll, view_once...).
          unsupported?: { type?: string };
          referral?: {
            source_type?: string;
            source_id?: string;
            headline?: string;
            body?: string;
            ctwa_clid?: string;
          };
        }[];
        statuses?: {
          id: string;
          status: "sent" | "delivered" | "read" | "failed";
          timestamp: string;
          recipient_id: string;
          errors?: { code: number; title: string; message?: string; error_data?: { details?: string } }[];
          // Present on the "sent" status update — Meta's own conversation id
          // plus how it was opened. "business_initiated" is the kind that
          // counts against the account's daily messaging limit tier.
          conversation?: { id: string; origin?: { type: string } };
        }[];
      };
    }[];
  }[];
};
