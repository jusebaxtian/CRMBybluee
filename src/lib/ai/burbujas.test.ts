import { describe, expect, it } from "vitest";
import { MAX_BURBUJAS, partirEnBurbujas, pausaAntesDe } from "@/lib/ai/burbujas";

describe("partirEnBurbujas", () => {
  it("un mensaje corto sale en una sola burbuja", () => {
    expect(partirEnBurbujas("¡Hola, Marilyn! ¿Cómo estás?")).toEqual(["¡Hola, Marilyn! ¿Cómo estás?"]);
  });

  it("parte por párrafos y junta un saludo corto con lo siguiente", () => {
    const r = partirEnBurbujas(
      "¡Hola! 😊\n\nEl plan PRO incluye agente de IA, campañas y 5 usuarios, todo con la API oficial de WhatsApp para que tu número no se bloquee.\n\n¿Quieres que te muestre cómo funciona en una demo?"
    );
    expect(r.length).toBeLessThanOrEqual(MAX_BURBUJAS);
    expect(r[0].startsWith("¡Hola! 😊")).toBe(true);
    expect(r[r.length - 1]).toContain("¿Quieres que te muestre");
  });

  it("un párrafo muy largo se parte por frases, nunca a mitad de frase", () => {
    const frase = "Con Bybluee tu equipo responde desde un solo número y la IA atiende de noche. ";
    const r = partirEnBurbujas(frase.repeat(8).trim());
    expect(r.length).toBeGreaterThan(1);
    expect(r.length).toBeLessThanOrEqual(MAX_BURBUJAS);
    for (const b of r) expect(b.endsWith(".")).toBe(true);
  });

  it("nunca manda más de 3 mensajes", () => {
    const largo = Array.from({ length: 8 }, (_, i) => `Punto ${i + 1}: ${"detalle importante del plan. ".repeat(4)}`).join("\n\n");
    expect(partirEnBurbujas(largo).length).toBe(MAX_BURBUJAS);
  });

  it("conserva las listas con saltos de línea en una misma burbuja", () => {
    const r = partirEnBurbujas("Tenemos estos planes:\n- Inicial\n- PRO\n- PRO anual");
    expect(r).toEqual(["Tenemos estos planes:\n- Inicial\n- PRO\n- PRO anual"]);
  });
});

describe("pausaAntesDe", () => {
  it("entre 1,2 y 3,5 segundos según el largo", () => {
    expect(pausaAntesDe("ok")).toBeGreaterThanOrEqual(1200);
    expect(pausaAntesDe("x".repeat(1000))).toBe(3500);
  });
});
