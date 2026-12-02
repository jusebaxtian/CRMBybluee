import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/conversations", () => ({}));

import { yaLlegoElReal, type OptimisticMessage } from "@/components/inbox/chat-pane";

const msg = (o: Partial<OptimisticMessage>): OptimisticMessage => ({
  id: "x", direction: "out", body: null, status: "sent", message_type: "text", media_url: null, media_mime_type: null, created_at: "2026-12-02T16:10:36Z", ...o,
});

describe("copias locales de mensajes enviados", () => {
  it("se esconde cuando llega el mensaje real con el mismo texto (caso del chat de David, 2 dic)", () => {
    const copia = msg({ id: "temp-1", status: "sending", body: "Si no usas plantillas", created_at: "2026-12-02T16:10:35Z" });
    const real = msg({ id: "r1", body: "Si no usas plantillas", created_at: "2026-12-02T16:10:36Z" });
    expect(yaLlegoElReal(copia, [real])).toBe(true);
  });

  it("no se esconde por un mensaje viejo con el mismo texto", () => {
    const copia = msg({ id: "temp-1", status: "sending", body: "Hola", created_at: "2026-12-02T16:10:35Z" });
    const viejo = msg({ id: "r0", body: "Hola", created_at: "2026-12-01T10:00:00Z" });
    expect(yaLlegoElReal(copia, [viejo])).toBe(false);
  });

  it("no la esconde un mensaje del cliente ni uno con otro texto", () => {
    const copia = msg({ id: "temp-1", status: "sending", body: "Gracias", created_at: "2026-12-02T16:10:35Z" });
    expect(yaLlegoElReal(copia, [msg({ direction: "in", body: "Gracias", created_at: "2026-12-02T16:10:40Z" })])).toBe(false);
    expect(yaLlegoElReal(copia, [msg({ body: "Otro", created_at: "2026-12-02T16:10:40Z" })])).toBe(false);
  });
});
