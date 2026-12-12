import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { armarAvisoDeMensaje } from "@/lib/push/aviso";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );
  configured = true;
}

/** Devuelve a cuantos dispositivos les llego el aviso (los que el servicio de push acepto). */
export async function sendPushToUsers(
  supabase: ReturnType<typeof createAdminClient>,
  userIds: string[],
  payload: { title: string; body: string; url?: string; conversationId?: string; tag?: string; unreadTotal?: number; unreadChat?: number }
): Promise<number> {
  if (!userIds.length) return 0;
  if (!process.env.VAPID_PRIVATE_KEY || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return 0;
  ensureConfigured();

  const { data: subscriptions } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth_key")
    .in("user_id", userIds);

  if (!subscriptions?.length) return 0;

  const body = JSON.stringify(payload);
  let entregados = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth_key },
          },
          body,
          // Android (FCM) entrega con prioridad "normal" en diferido cuando el
          // celular esta en reposo (Doze): la prueba llegaba porque se manda con
          // el celular en la mano, los mensajes reales no. "high" los entrega ya.
          { urgency: "high", TTL: 60 * 60 * 24 }
        );
        entregados += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        // Expired/invalid subscription — clean it up so future sends don't retry it.
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    })
  );
  return entregados;
}

// Avisa al asesor del chat o, si no tiene, a los duenos/administradores (los
// que hoy pueden ver el chat). Ademas, a los duenos/administradores que
// encendieron "Avisarme de todos los chats" (0204), sea de quien sea el chat.
export async function notifyNewMessage(
  supabase: ReturnType<typeof createAdminClient>,
  workspaceId: string,
  conversationId: string,
  assignedAgentId: string | null,
  contactName: string | null,
  contactPhone: string,
  messagePreview: string
) {
  const { data: jefes } = await supabase
    .from("workspace_members")
    .select("user_id, avisar_todos_los_chats")
    .eq("workspace_id", workspaceId)
    .in("role", ["owner", "admin"]);

  const destinatarios = new Set<string>();
  if (assignedAgentId) destinatarios.add(assignedAgentId);
  for (const j of jefes ?? []) {
    if (!assignedAgentId || j.avisar_todos_los_chats) destinatarios.add(j.user_id as string);
  }
  if (!destinatarios.size) return;

  // Las cuentas reales, calculadas con la misma regla que la bandeja: asi el
  // icono y el "(N)" no dependen de cuantos avisos viejos queden en el celular.
  // El total depende de quien lo recibe (un asesor ve solo lo suyo), por eso
  // se calcula por persona; lo del chat es igual para todos.
  let unreadChat: number | undefined;
  try {
    const { data: conv } = await supabase.from("conversations").select("last_read_at").eq("id", conversationId).maybeSingle();
    let consulta = supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .eq("direction", "in");
    if (conv?.last_read_at) consulta = consulta.gt("created_at", conv.last_read_at);
    const { count } = await consulta;
    if (count !== null) unreadChat = Math.max(1, count);
  } catch {
    // Si no se puede calcular, el aviso sale igual y el celular usa su cuenta de respaldo.
  }

  await Promise.all(
    [...destinatarios].map(async (userId) => {
      let unreadTotal: number | undefined;
      try {
        const { data: total } = await supabase.rpc("chats_sin_leer_total", { p_workspace: workspaceId, p_user: userId });
        if (total !== null && total !== undefined) unreadTotal = Number(total);
      } catch {
        // Igual que arriba: sin cuenta, el aviso sale igual.
      }
      await sendPushToUsers(
        supabase,
        [userId],
        armarAvisoDeMensaje({ contactName, contactPhone, messagePreview, conversationId, unreadTotal, unreadChat })
      );
    })
  );
}
