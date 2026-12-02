import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { cuerpoDeCompra } from "@/lib/meta/conversions";

describe("compra a Meta (Conversions API para mensajeria)", () => {
  it("lleva el clic y la cuenta de WhatsApp dentro de user_data, y el valor en custom_data", () => {
    const cuerpo = cuerpoDeCompra({
      wabaId: "1234567890",
      ctwaClid: "ARAkLkA8rmlFeiCktEJQ",
      valorCents: 12_000_000,
      moneda: "COP",
      cuando: new Date("2026-12-01T15:00:00Z"),
    });
    const evento = cuerpo.data[0];
    expect(evento.event_name).toBe("Purchase");
    expect(evento.action_source).toBe("business_messaging");
    expect(evento.messaging_channel).toBe("whatsapp");
    expect(evento.user_data).toEqual({ whatsapp_business_account_id: "1234567890", ctwa_clid: "ARAkLkA8rmlFeiCktEJQ" });
    expect(evento.custom_data).toEqual({ currency: "COP", value: 120000 });
    expect(evento.event_time).toBe(Math.floor(Date.UTC(2026, 11, 1, 15) / 1000));
    expect("ctwa_clid" in evento).toBe(false);
  });

  it("sin valor en la etiqueta, manda 0", () => {
    const cuerpo = cuerpoDeCompra({ wabaId: "1", ctwaClid: "x", valorCents: null, moneda: "COP", cuando: new Date() });
    expect(cuerpo.data[0].custom_data.value).toBe(0);
  });
});
