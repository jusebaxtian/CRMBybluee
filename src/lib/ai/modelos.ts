import type { Proveedor } from "@/lib/ai/llave";

/**
 * Modelos que se pueden escoger en el agente de IA. Sin red ni secretos: la usa
 * tambien el navegador. Solo entran modelos probados con las respuestas y la
 * agenda del agente (18 dic 2026).
 */
export type ModeloDeIa = { id: string; nombre: string };

export const MODELOS: Record<Proveedor, ModeloDeIa[]> = {
  openai: [
    { id: "gpt-4o-mini", nombre: "GPT-4o mini" },
    { id: "gpt-4.1-mini", nombre: "GPT-4.1 mini" },
    { id: "gpt-5.4-mini", nombre: "GPT-5.4 mini" },
    { id: "gpt-4o", nombre: "GPT-4o" },
    { id: "gpt-4.1", nombre: "GPT-4.1" },
    { id: "gpt-5.4", nombre: "GPT-5.4" },
    { id: "gpt-6-luna", nombre: "GPT-6 Luna" },
    { id: "gpt-6.1-terra", nombre: "GPT-6.1 Terra" },
    { id: "gpt-6.2-sol", nombre: "GPT-6.2 Sol" },
  ],
  anthropic: [
    { id: "claude-haiku-5-5", nombre: "Claude Haiku 5.5 — el más económico" },
    { id: "claude-sonnet-5-5", nombre: "Claude Sonnet 5.5 — recomendado" },
    { id: "claude-opus-5-5", nombre: "Claude Opus 5.5 — el más capaz y costoso" },
    { id: "claude-sonnet-5", nombre: "Claude Sonnet 5 — versión anterior" },
  ],
};

/** La lista del proveedor. El modelo ya guardado siempre aparece, aunque no este en ella. */
export function modelosParaElegir(proveedor: Proveedor, guardado?: string | null): ModeloDeIa[] {
  const lista = MODELOS[proveedor];
  return !guardado || lista.some((m) => m.id === guardado) ? lista : [...lista, { id: guardado, nombre: `${guardado} (el que tienes hoy)` }];
}

/** Modelos de OpenAI que razonan antes de responder: gastan parte del limite pensando. */
export const razonaOpenAi = (modelo: string) => /^(gpt-([5-9]|\d\d)|o\d)/.test(modelo);
/** Claude 5 en adelante piensa por defecto y acepta el nivel de esfuerzo. */
export const piensaClaude = (modelo: string) => /^claude-[a-z]+-([5-9]|\d\d)(-|$)/.test(modelo);
