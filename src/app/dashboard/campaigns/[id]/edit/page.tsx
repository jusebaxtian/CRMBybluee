import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { personasConChats } from "@/lib/agents";
import { NewCampaignForm, type CampaignInitialValues } from "@/components/campaigns/new-campaign-form";
import { getWorkspaceId } from "@/lib/workspace";
import { requireModule } from "@/lib/entitlements";
import { noSePuedeUsar } from "@/lib/whatsapp/limite-plantilla";
import { esEtapa } from "@/lib/leads/etapas";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  await requireModule(supabase, workspaceId, "campaigns");

  const { data: campaign } = await supabase
    .from("campaigns")
    .select(
      "id, name, status, send_type, template_id, message_body, media_url, media_filename, audience_tag_ids, audience_exclude_tag_ids, audience_etapas, audience_asignado_id, audience_etapa_fecha_de, audience_etapa_desde, audience_etapa_hasta, audience_created_from, audience_created_to, audience_window, scheduled_at, whatsapp_account_id"
    )
    .eq("id", id)
    .eq("workspace_id", workspaceId ?? "")
    .maybeSingle();

  if (!campaign) notFound();
  if (campaign.status !== "draft") notFound();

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

  const initialValues: CampaignInitialValues = {
    name: campaign.name,
    sendType: campaign.send_type as "template" | "free_text",
    templateId: campaign.template_id,
    messageBody: campaign.message_body,
    mediaUrl: campaign.media_url,
    mediaFilename: campaign.media_filename,
    includeTagIds: campaign.audience_tag_ids ?? [],
    excludeTagIds: campaign.audience_exclude_tag_ids ?? [],
    etapas: campaign.audience_etapas ?? [],
    asignadoId: campaign.audience_asignado_id ?? null,
    etapaFecha:
      esEtapa(campaign.audience_etapa_fecha_de) && (campaign.audience_etapa_desde || campaign.audience_etapa_hasta)
        ? { de: campaign.audience_etapa_fecha_de, desde: campaign.audience_etapa_desde, hasta: campaign.audience_etapa_hasta }
        : null,
    createdFrom: campaign.audience_created_from ? campaign.audience_created_from.slice(0, 10) : null,
    createdTo: campaign.audience_created_to ? campaign.audience_created_to.slice(0, 10) : null,
    scheduledAt: campaign.scheduled_at,
    whatsappAccountId: campaign.whatsapp_account_id,
  };

  return (
    <div className="mx-auto max-w-lg">
      <div className="rounded-[13px] border border-border bg-surface p-6">
        <h1 className="mb-4 font-dash-display text-[22px] font-bold tracking-[-.4px] text-foreground">Editar campaña</h1>
        <NewCampaignForm
          templates={plantillasUsables}
          tags={tags ?? []}
          whatsappAccounts={whatsappAccounts ?? []}
          mode="edit"
          campaignId={campaign.id}
          initialValues={initialValues}
          usaEtapas={!!espacio?.usa_etapas}
          asesores={espacio?.usa_etapas ? await personasConChats(supabase, workspaceId ?? null) : []}
        />
      </div>
    </div>
  );
}
