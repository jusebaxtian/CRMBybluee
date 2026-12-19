import { describe, expect, it } from "vitest";
import { turnosParaClaude } from "@/lib/ai/providers";
import { modelosParaElegir, piensaClaude, razonaOpenAi } from "@/lib/ai/modelos";

const c = { role: "user" as const, content: "hola" };
const n = { role: "assistant" as const, content: "¡Hola!" };

describe("turnos para Claude", () => {
  it("siempre empieza y termina con el cliente, sin perder mensajes", () => {
    for (const h of [[c], [c, n], [n, c], [n], []]) {
      const t = turnosParaClaude(h);
      expect(t[0].role).toBe("user");
      expect(t[t.length - 1].role).toBe("user");
      for (const m of h) expect(t).toContain(m);
    }
  });
  it("no toca una conversación normal", () => {
    expect(turnosParaClaude([c, n, c])).toEqual([c, n, c]);
  });
});

describe("modelos", () => {
  it("distingue los que piensan", () => {
    expect(["claude-sonnet-5-5", "claude-haiku-5-5", "claude-sonnet-5"].every(piensaClaude)).toBe(true);
    expect(["claude-haiku-4-5", "claude-sonnet-4-5-20250929"].some(piensaClaude)).toBe(false);
    expect(["gpt-5.4", "gpt-6-luna"].every(razonaOpenAi)).toBe(true);
    expect(["gpt-4o-mini", "gpt-4.1"].some(razonaOpenAi)).toBe(false);
  });
  it("el modelo guardado siempre aparece en la lista", () => {
    expect(modelosParaElegir("openai", "gpt-raro").some((m) => m.id === "gpt-raro")).toBe(true);
    expect(modelosParaElegir("openai", "gpt-4o")).toHaveLength(modelosParaElegir("openai").length);
  });
});
