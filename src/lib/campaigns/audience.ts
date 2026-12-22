import type { SupabaseClient } from "@supabase/supabase-js";
import type { Etapa } from "@/lib/leads/etapas";
import { finDelDia, inicioDelDia } from "@/lib/leads/meses";

export type AudienceParams = {
  includeTagIds: string[];
  excludeTagIds: string[];
  createdFromRaw: string | null; // "YYYY-MM-DD"
  createdToRaw: string | null; // "YYYY-MM-DD"
  audienceWindow: "all" | "open";
  /** Solo los contactos en estas etapas (migracion 0168). Vacio o ausente = sin filtrar. */
  etapas?: string[];
  /** Solo los contactos con una conversacion asignada a este asesor (0179). */
  asignadoId?: string | null;
  /**
   * Solo los contactos que llegaron a esta etapa entre estas fechas ("AAAA-MM-DD",
   * dias de Colombia), igual que el filtro de fechas de Admin > Leads (0210).
   */
  etapaFecha?: EtapaFecha | null;
};

export type EtapaFecha = { de: Etapa; desde: string | null; hasta: string | null };

/** Columna de lead_etapas con la fecha en que el contacto llego a cada etapa. */
const COLUMNA_DE_ETAPA: Record<Etapa, string> = {
  frio: "frio_el",
  tibio: "tibio_el",
  caliente: "caliente_el",
  pago: "pago_el",
  inactivo: "inactivo_el",
  no_interesado: "no_interesado_el",
};

type ResolvedRecipientRow = { contact_id: string; has_open_window: boolean };

// Resolves a campaign's audience filters (include/exclude tags, creation
// date range, 24h window) down to the final list of contact ids that would
// receive the campaign — shared by campaign creation, editing, the "count
// recipients" preview, and the scheduler, so all four always agree.
//
// Everything (tag matching, date range, the mandatory "no seguimientos"
// exclusion, and the open-window check) is computed in a single RPC call
// (resolve_campaign_recipients) instead of a chain of REST queries chained
// with growing `?id=in.(...)` lists — a tag matching 100+ contacts used to
// build a query string long enough to get a silent 502 from nginx, which
// read back as "0 contacts" with no visible error. RPC parameters travel in
// the POST body, so this has no such ceiling.
export async function resolveCampaignAudience(
  supabase: SupabaseClient,
  workspaceId: string,
  params: AudienceParams
): Promise<{ contactIds: string[]; matchedBeforeWindow: number }> {
  const { includeTagIds, excludeTagIds, createdFromRaw, createdToRaw, audienceWindow, etapas, asignadoId, etapaFecha } = params;

  // PostgREST hard-caps ANY single response (including an RPC that returns
  // a table, like this one) at 1000 rows — a tag matching more than that
  // used to make the count/send silently stop at 1000 regardless of the
  // real audience size, with no error. Page through with .range() until
  // a batch comes back short.
  const PAGE_SIZE = 1000;
  const rows: ResolvedRecipientRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .rpc("resolve_campaign_recipients", {
        p_workspace_id: workspaceId,
        p_include_tag_ids: includeTagIds.length > 0 ? includeTagIds : null,
        p_exclude_tag_ids: excludeTagIds.length > 0 ? excludeTagIds : null,
        p_created_from: createdFromRaw ? new Date(createdFromRaw).toISOString() : null,
        p_created_to: createdToRaw ? new Date(`${createdToRaw}T23:59:59.999`).toISOString() : null,
        p_etapas: etapas && etapas.length > 0 ? etapas : null,
      })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      console.error("resolve_campaign_recipients failed:", error.message);
      break;
    }
    const batch = (data ?? []) as ResolvedRecipientRow[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  // Un contacto, una vez. La funcion de la base ya agrupa por contacto (0132),
  // pero esto es lo ultimo antes de guardar destinatarios, y la tabla rechaza
  // el lote ENTERO si un contacto se repite: el 5 oct 2026 eso dejo campañas
  // vacias en citytours porque un contacto con una conversacion por linea
  // salia tres veces. La ventana queda abierta si lo esta en cualquiera.
  const ventanaPorContacto = new Map<string, boolean>();
  for (const r of rows) {
    ventanaPorContacto.set(r.contact_id, (ventanaPorContacto.get(r.contact_id) ?? false) || r.has_open_window);
  }
  // Solo los asignados a un asesor: se cruza con sus conversaciones.
  if (asignadoId) {
    const suyos = new Set<string>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("conversations")
        .select("contact_id")
        .eq("workspace_id", workspaceId)
        .eq("assigned_agent_id", asignadoId)
        .order("id")
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) {
        console.error("audiencia por asesor:", error.message);
        // Sin poder filtrar no se manda a nadie: mejor cero que a todos.
        return { contactIds: [], matchedBeforeWindow: 0 };
      }
      for (const c of data ?? []) suyos.add(c.contact_id as string);
      if ((data ?? []).length < PAGE_SIZE) break;
    }
    for (const id of [...ventanaPorContacto.keys()]) if (!suyos.has(id)) ventanaPorContacto.delete(id);
  }

  // Solo los que llegaron a la etapa en el rango: se cruza con lead_etapas.
  if (etapaFecha && (etapaFecha.desde || etapaFecha.hasta)) {
    const columna = COLUMNA_DE_ETAPA[etapaFecha.de];
    const enRango = new Set<string>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      let consulta = supabase.from("lead_etapas").select("contact_id").eq("workspace_id", workspaceId);
      if (etapaFecha.desde) consulta = consulta.gte(columna, inicioDelDia(etapaFecha.desde));
      if (etapaFecha.hasta) consulta = consulta.lte(columna, finDelDia(etapaFecha.hasta));
      const { data, error } = await consulta.order("contact_id").range(offset, offset + PAGE_SIZE - 1);
      if (error) {
        console.error("audiencia por fecha de etapa:", error.message);
        // Igual que con el asesor: sin poder filtrar no se manda a nadie.
        return { contactIds: [], matchedBeforeWindow: 0 };
      }
      for (const l of data ?? []) enRango.add(l.contact_id as string);
      if ((data ?? []).length < PAGE_SIZE) break;
    }
    for (const id of [...ventanaPorContacto.keys()]) if (!enRango.has(id)) ventanaPorContacto.delete(id);
  }

  const matchedBeforeWindow = ventanaPorContacto.size;
  const contactIds = [...ventanaPorContacto]
    .filter(([, abierta]) => audienceWindow !== "open" || abierta)
    .map(([id]) => id);

  return { contactIds, matchedBeforeWindow };
}
