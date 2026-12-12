import { describe, expect, it } from "vitest";
import { traducirErrorEnvio, traducirErrorMeta } from "./errores";

describe("traducirErrorMeta", () => {
  it("131031 no manda al cliente a la tarjeta", () => {
    const t = traducirErrorMeta({ code: 131031, message: "Business account has been locked" });
    expect(t).toContain("No es un problema de pago");
    expect(t).not.toMatch(/tarjeta/i);
  });

  it("131042 sí es el de pago", () => {
    expect(traducirErrorMeta({ code: 131042 })).toMatch(/Facturación y pagos/);
  });

  it("traduce el bloqueo hecho por el propio negocio, que salía en inglés", () => {
    const t = traducirErrorEnvio({ message: "End user is blocked by the business. The message cannot be delivered." });
    expect(t).toBe(
      "No se pudo enviar: Tú bloqueaste a esta persona en WhatsApp, así que no se le pueden enviar mensajes. Desbloquéala desde la app de WhatsApp Business o desde WhatsApp Manager si quieres volver a escribirle.",
    );
  });

  it("traduce el certificado incorrecto, que salía en inglés", () => {
    expect(traducirErrorMeta({ message: "Message failed to send because there was an error related to your certificate. Please re-register on Cloud API." }))
      .toContain("Desconecta la línea");
  });

  it("todas las traducciones empiezan con mayúscula", () => {
    for (const code of [131026, 131031, 131048, 131042, 10, 133005]) {
      const t = traducirErrorMeta({ code });
      expect(t[0]).toBe(t[0].toUpperCase());
    }
  });

  it("sin traducción deja el texto de Meta sin enlaces", () => {
    expect(traducirErrorMeta({ message: "Algo raro https://business.facebook.com/x?y=1 pasó" })).toBe("Algo raro pasó");
  });
});

describe("errores de mensajes entrantes", () => {
  it("131060 se muestra como pendiente y no como envio fallido", async () => {
    const { traducirErrorEntrante, AVISO_PENDIENTE } = await import("./errores");
    const t = traducirErrorEntrante({ code: 131060, title: "This message is unavailable." });
    expect(t.startsWith(AVISO_PENDIENTE)).toBe(true);
    expect(t).not.toMatch(/No se pudo enviar/);
  });
  it("131051 explica el tipo cuando Meta lo dice", async () => {
    const { traducirErrorEntrante } = await import("./errores");
    expect(traducirErrorEntrante({ code: 131051 }, "edit")).toMatch(/editó/);
    expect(traducirErrorEntrante({ code: 131051 })).not.toMatch(/No se pudo enviar/);
  });
});
