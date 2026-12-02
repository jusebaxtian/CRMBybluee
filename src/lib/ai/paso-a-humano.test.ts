import { describe, expect, it } from "vitest";
import { clientePideReunion } from "@/lib/ai/paso-a-humano";

describe("clientePideReunion", () => {
  it("detecta los mensajes reales de Marilyn (30 nov 2026)", () => {
    expect(clientePideReunion("Es posible cuadrar una reunión virtual de unos 15 minutos para aclarar algunas dudas y seguidamente haré el pago")).toBe(true);
    expect(
      clientePideReunion(
        "Reunión  Lunes, 30 de noviembre · 16:00 – 17:00 Zona horaria: America/Bogota Información para unirse con Google Meet Enlace de la videollamada: https://meet.google.com/jsk-eayy-nzb"
      )
    ).toBe(true);
    expect(clientePideReunion("Si , logré ver el vídeo pero quiero agendar una reunión.")).toBe(true);
  });

  it("detecta enlaces y llamadas", () => {
    expect(clientePideReunion("https://us02web.zoom.us/j/123")).toBe(true);
    expect(clientePideReunion("me pueden hacer una videollamada?")).toBe(true);
    expect(clientePideReunion("llámame mañana")).toBe(true);
    // Las demos ya no pasan a una persona: Juanes responde que no hay demos y manda el video.
    expect(clientePideReunion("quiero una demo en vivo")).toBe(false);
  });

  it("no confunde preguntas normales", () => {
    expect(clientePideReunion("Gracias")).toBe(false);
    expect(clientePideReunion("¿cuánto cuesta el plan?")).toBe(false);
    expect(clientePideReunion("¿tienen cuenta demo para probar?")).toBe(false);
    expect(clientePideReunion("Ok te estamos esperando")).toBe(false);
  });
});
