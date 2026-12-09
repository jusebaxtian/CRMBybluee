import type { SupabaseClient } from "@supabase/supabase-js";

type Reparto = { agent_id: string; percent: number }[];

/**
 * Al borrar un asesor, lo saca de las automatizaciones y seguimientos del espacio:
 * - del reparto por porcentaje (si quedan menos de 2, la accion queda con los que hay);
 * - de «Asignar a un agente», que queda sin agente.
 * Sin esto su id seguia en el reparto y su porcentaje iba a un usuario borrado
 * (caso El bodegon de lo importado, 2026-12-09). Los Flujos no lo necesitan:
 * flujo_elegir_agente ya ignora a quien no esta en el equipo.
 */
export async function quitarAsesorDeAutomatizaciones(admin: SupabaseClient, workspaceId: string, userId: string) {
  const { data: automatizaciones } = await admin.from("automations").select("id").eq("workspace_id", workspaceId);
  const ids = (automatizaciones ?? []).map((a: { id: string }) => a.id);
  if (!ids.length) return;

  const { data: acciones } = await admin
    .from("automation_actions")
    .select("id, action_type, target_agent_id, agent_distribution")
    .in("automation_id", ids)
    .in("action_type", ["assign_agent", "assign_agent_random"]);

  for (const a of (acciones ?? []) as { id: string; action_type: string; target_agent_id: string | null; agent_distribution: Reparto | null }[]) {
    if (a.action_type === "assign_agent" && a.target_agent_id === userId) {
      await admin.from("automation_actions").update({ target_agent_id: null }).eq("id", a.id);
    }
    if (a.action_type === "assign_agent_random" && a.agent_distribution?.some((d) => d.agent_id === userId)) {
      const resto = a.agent_distribution.filter((d) => d.agent_id !== userId);
      await admin.from("automation_actions").update({ agent_distribution: resto }).eq("id", a.id);
    }
  }
}
