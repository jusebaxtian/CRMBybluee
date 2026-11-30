import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

// Se importa una vez al inicio: importarlo dentro de cada prueba superaba los
// 5 s con toda la suite corriendo en paralelo.
import { formatoWhatsApp } from "@/lib/ai/agent";

describe("formatoWhatsApp: enlaces con formato Markdown", () => {
  it("[texto](enlace) queda como 'texto: enlace' porque WhatsApp no lo muestra como enlace", () => {
    expect(formatoWhatsApp("👉 [Video Testimonio](https://crmbybluee.blue)")).toBe("👉 Video Testimonio: https://crmbybluee.blue");
  });
  it("un enlace normal no cambia", () => {
    expect(formatoWhatsApp("Mira https://crmbybluee.blue")).toBe("Mira https://crmbybluee.blue");
  });
});
