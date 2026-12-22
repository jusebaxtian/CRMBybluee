import { createClient } from "@/lib/supabase/server";
import { NewCampaignForm } from "@/components/campaigns/new-campaign-form";
import { getWorkspaceId } from "@/lib/workspace";
import { requireModule } from "@/lib/entitlements";
import { noSePuedeUsar } from "@/lib/whatsapp/limite-plantilla";
import { esEtapa } from "@/lib/leads/etapas";
import { diaValido } from "@/lib/leads/meses";
import { personasConChats } from "@/lib/agents";

type DesdeLeads = { etapa?: string; asignado?: string; fechaDe?: string; desde?: string; hasta?: string };

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<DesdeLeads> }) {
  const { etapa, asignado, fechaDe, desde, hasta } = await searchParams;
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  await requireModule(supabase, workspaceId, "campaigns");

  const { data: templates } = await supabase
    .from("templates")
    .select("id, meta_template_name, status, waba_id, category, body_text, header_format, header_text, header_media_url, buttons, variables_origen")
    .eq("workspace_id", workspaceId ?? "")
    .eq("status", "APPROVED")
    .eq("created_via", "crm")
    .order("meta_template_name");

  // Fuera de la lista las plantillas cuyo cuerpo se pasa del limite de
  // WhatsApp al reemplazar las variables: siguen aprobadas en Meta, pero todo
  // envio con ellas falla (error 132005), asi que no se ofrecen.
  const plantillasUsables = (templates ?? []).filter((t) => !noSePuedeUsar(t.body_text));

  const { data: tags } = await supabase
    .from("tags")
    .select("id, name, excludes_followups")
    .eq("workspace_id", workspaceId ?? "")
    .order("name");

  const { data: whatsappAccounts } = await supabase
    .from("whatsapp_accounts")
    .select("id, label, display_phone_number, waba_id")
    .eq("workspace_id", workspaceId ?? "")
    .neq("status", "frozen")
    .order("connected_at");

  const { data: espacio } = await supabase.from("workspaces").select("usa_etapas").eq("id", workspaceId ?? "").maybeSingle();
  const usaEtapas = !!espacio?.usa_etapas;
  const asesores = usaEtapas ? await personasConChats(supabase, workspaceId) : [];

  return (
    <div className="mx-auto max-w-lg">
      <div className="rounded-[13px] border border-border bg-surface p-6">
        <h1 className="mb-4 font-dash-display text-[22px] font-bold tracking-[-.4px] text-foreground">Nueva campaña</h1>
        <NewCampaignForm
          templates={plantillasUsables}
          tags={tags ?? []}
          whatsappAccounts={whatsappAccounts ?? []}
          usaEtapas={usaEtapas}
          etapasIniciales={usaEtapas && esEtapa(etapa) ? [etapa] : []}
          asesores={asesores}
          asignadoInicial={asesores.some((a) => a.id === asignado) ? (asignado as string) : ""}
          etapaFechaInicial={
            usaEtapas && (diaValido(desde) || diaValido(hasta))
              ? { de: esEtapa(fechaDe) ? fechaDe : "frio", desde: diaValido(desde), hasta: diaValido(hasta) }
              : null
          }
        />
      </div>
    </div>
  );
}
