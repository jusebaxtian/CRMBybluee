import type { createAdminClient } from "@/lib/supabase/admin";
import { AVISO_PENDIENTE } from "@/lib/whatsapp/errores";
import { resolveSendAccount } from "@/lib/whatsapp/account";
import { sendTextMessage } from "@/lib/whatsapp/graph";
import { recordOutboundMessage } from "@/lib/messaging/record";
import { agenteDeLaLinea, maybeRespondWithAiAgent } from "@/lib/ai/agent";
import { isContactExcludedFromAutomations } from "@/lib/automations/engine";
import { debeSaludar, ESPERA_SALUDO_PENDIENTE_MS, HORAS_DE_CHAT_NUEVO, NOTA_PARA_LA_IA, textoDelSaludo } from "@/lib/whatsapp/saludo-pendiente-texto";

/**
 * Saludo cuando el primer mensaje de un cliente llega vacio (131060, 0212).
 *
 * En coexistencia el primer mensaje a veces llega sin contenido. Casi siempre
 * Meta lo reenvia en segundos y el CRM lo procesa normal (ingest.ts). Si no,
 * el lead de pauta se quedaba sin respuesta. Sebastian pidio (22 dic 2026) que
 * a los 10 segundos se le salude como si hubiera escrito "Hola", sin que el
 * cliente se entere de que su mensaje no cargo.
 */

type Supabase = ReturnType<typeof createAdminClient>;

export async function saludarSiSigueVacio(
  supabase: Supabase,
  d: { workspaceId: string; conversationId: string; contactId: string; waId: string; whatsappAccountId: string | null; waMessageId: string },
  esperaMs = ESPERA_SALUDO_PENDIENTE_MS
): Promise<void> {
  await new Promise((res) => setTimeout(res, esperaMs));

  const { data: espacio } = await supabase
    .from("workspaces")
    .select("saludo_pendiente_activo, saludo_pendiente_texto")
    .eq("id", d.workspaceId)
    .maybeSingle();
  if (!espacio?.saludo_pendiente_activo) return;

  // Si Meta ya mando el contenido, el aviso se borro y el mensaje real se proceso.
  const { data: aviso } = await supabase
    .from("messages")
    .select("id, created_at, message_type, error_detail")
    .eq("wa_message_id", d.waMessageId)
    .maybeSingle();
  const sigueVacio = !!aviso && aviso.message_type === "unsupported" && !!(aviso.error_detail as string | null)?.startsWith(AVISO_PENDIENTE);
  if (!aviso || !sigueVacio) return;

  const llegada = aviso.created_at as string;
  const desde = new Date(Date.parse(llegada) - HORAS_DE_CHAT_NUEVO * 3_600_000).toISOString();
  const [{ count: antes }, { count: despues }] = await Promise.all([
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", d.conversationId).gte("created_at", desde).lt("created_at", llegada),
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", d.conversationId).gt("created_at", llegada).neq("id", aviso.id),
  ]);
  if (!debeSaludar({ sigueVacio, mensajesAntes: antes ?? 0, mensajesDespues: despues ?? 0 })) return;

  // Con la IA encendida en la linea, saluda la IA con su tono.
  const { data: chat } = await supabase
    .from("conversations")
    .select("ai_handoff_requested, ai_manually_paused, assigned_agent_id")
    .eq("id", d.conversationId)
    .maybeSingle();
  if (!chat || chat.ai_handoff_requested || chat.ai_manually_paused) return;
  if (await isContactExcludedFromAutomations(supabase, d.contactId)) return;

  const agente = await agenteDeLaLinea(supabase, d.workspaceId, d.whatsappAccountId, d.waId, (chat.assigned_agent_id as string | null) ?? null);
  if (agente?.is_active) {
    console.info("saludo de mensaje pendiente: responde la IA", { workspaceId: d.workspaceId, conversationId: d.conversationId });
    await maybeRespondWithAiAgent(supabase, d.workspaceId, d.conversationId, d.contactId, { notaEnLugarDelMensaje: NOTA_PARA_LA_IA });
    return;
  }

  const cuenta = await resolveSendAccount(supabase, d.workspaceId, d.whatsappAccountId);
  if (!cuenta) return;
  const texto = textoDelSaludo(espacio.saludo_pendiente_texto as string | null);
  const enviado = await sendTextMessage(cuenta.phone_number_id, cuenta.access_token, d.waId, texto);
  await recordOutboundMessage(supabase, {
    conversationId: d.conversationId,
    messageType: "text",
    body: texto,
    waMessageId: enviado.messages[0]?.id,
    origen: "sistema",
  });
  console.info("saludo de mensaje pendiente: enviado", { workspaceId: d.workspaceId, conversationId: d.conversationId });
}
