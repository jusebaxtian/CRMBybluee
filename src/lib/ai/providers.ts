import OpenAI, { toFile } from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { piensaClaude, razonaOpenAi } from "@/lib/ai/modelos";

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Formato obligatorio de la respuesta: el proveedor garantiza que el JSON lo cumple. */
export type EsquemaDeRespuesta = { nombre: string; esquema: Record<string, unknown> };

// Los modelos que razonan gastan el limite de salida pensando: con 500 la
// respuesta salia cortada o vacia. A los demas les basta el limite corto.
const LIMITE_CON_RAZONAMIENTO = 4000;

export async function callOpenAi(
  apiKey: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  formato?: EsquemaDeRespuesta
): Promise<string> {
  const client = new OpenAI({ apiKey });
  const completion = await client.chat.completions.create({
    model,
    ...limiteOpenAi(model, formato ? 900 : 500),
    ...(formato
      ? { response_format: { type: "json_schema" as const, json_schema: { name: formato.nombre, strict: true, schema: formato.esquema } } }
      : {}),
    messages: [{ role: "system", content: systemPrompt }, ...history],
  });
  return completion.choices[0]?.message?.content?.trim() ?? "";
}

function limiteOpenAi(model: string, corto: number) {
  return razonaOpenAi(model)
    ? { max_completion_tokens: LIMITE_CON_RAZONAMIENTO, reasoning_effort: "low" as const }
    : { max_completion_tokens: corto };
}

/**
 * Claude exige que la conversacion empiece y termine con un turno del cliente.
 * Un chat puede empezar con una campana, o terminar con un mensaje del negocio
 * (una respuesta rapida, o el cliente mando algo sin texto): antes daba error 400
 * y el cliente se quedaba sin respuesta.
 */
export function turnosParaClaude(history: ChatTurn[]): ChatTurn[] {
  const turnos = [...history];
  if (turnos[0]?.role !== "user") turnos.unshift({ role: "user", content: "[Inicio del chat]" });
  if (turnos[turnos.length - 1].role !== "user") {
    turnos.push({ role: "user", content: "[Nota interna, no la menciones: continúa la conversación con el siguiente mensaje para el cliente, sin repetir lo que ya le dijiste.]" });
  }
  return turnos;
}

export async function callClaude(
  apiKey: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  formato?: EsquemaDeRespuesta
): Promise<string> {
  const client = new Anthropic({ apiKey });
  const piensa = piensaClaude(model);
  const message = await client.messages.create({
    model,
    max_tokens: piensa ? LIMITE_CON_RAZONAMIENTO : formato ? 900 : 500,
    ...(piensa || formato
      ? {
          output_config: {
            ...(piensa ? { effort: "low" as const } : {}),
            ...(formato ? { format: { type: "json_schema" as const, schema: formato.esquema } } : {}),
          },
        }
      : {}),
    system: systemPrompt,
    messages: turnosParaClaude(history),
  });
  const textBlock = message.content.find((b) => b.type === "text");
  return textBlock && "text" in textBlock ? textBlock.text.trim() : "";
}

export type MimeDeImagen = "image/jpeg" | "image/png" | "image/webp";

/**
 * Le muestra una imagen al modelo y devuelve su texto. Con limite de tiempo: una
 * imagen que no se deja leer no debe quedarse esperando los 10 minutos por defecto.
 */
export async function leerImagenConIa(
  provider: "openai" | "anthropic",
  apiKey: string,
  model: string,
  imagen: { base64: string; mime: MimeDeImagen },
  instruccion: string
): Promise<string> {
  const opciones = { apiKey, timeout: 30_000, maxRetries: 1 };
  if (provider === "openai") {
    const completion = await new OpenAI(opciones).chat.completions.create({
      model,
      ...limiteOpenAi(model, 500),
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: instruccion },
            { type: "image_url", image_url: { url: `data:${imagen.mime};base64,${imagen.base64}` } },
          ],
        },
      ],
    });
    return completion.choices[0]?.message?.content?.trim() ?? "";
  }
  const message = await new Anthropic(opciones).messages.create({
    model,
    max_tokens: piensaClaude(model) ? LIMITE_CON_RAZONAMIENTO : 500,
    ...(piensaClaude(model) ? { output_config: { effort: "low" as const } } : {}),
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: imagen.mime, data: imagen.base64 } },
          { type: "text", text: instruccion },
        ],
      },
    ],
  });
  const textBlock = message.content.find((b) => b.type === "text");
  return textBlock && "text" in textBlock ? textBlock.text.trim() : "";
}

// Whisper transcription only exists on OpenAI — used to give the AI (and
// the inbox) a text version of a voice note. Only called when the workspace
// has an OpenAI key connected, using that same key.
export async function transcribeAudio(
  apiKey: string,
  audioBlob: Blob,
  filename: string
): Promise<string> {
  const client = new OpenAI({ apiKey });
  const file = await toFile(audioBlob, filename);
  const transcription = await client.audio.transcriptions.create({
    file,
    model: "whisper-1",
    language: "es",
  });
  return transcription.text.trim();
}

export async function callAiProvider(
  provider: "openai" | "anthropic",
  apiKey: string,
  model: string,
  systemPrompt: string,
  history: ChatTurn[],
  formato?: EsquemaDeRespuesta
): Promise<string> {
  return provider === "openai"
    ? callOpenAi(apiKey, model, systemPrompt, history, formato)
    : callClaude(apiKey, model, systemPrompt, history, formato);
}
