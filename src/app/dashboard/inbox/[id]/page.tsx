import { remitenteDe } from "@/lib/inbox/remitente";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Zap, Megaphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { cargarCiclos } from "@/lib/inbox/ciclo-de-plan";
import { claseAvatar, EtiquetaCiclo } from "@/components/inbox/etiqueta-ciclo";
import { EtapaDelLead } from "@/components/inbox/etapa-del-lead";
import { contactoEnBloqueDeIa } from "@/lib/flujos/motor";
import { esEtapa } from "@/lib/leads/etapas";
import { ContactTagPicker } from "@/components/tags/contact-tag-picker";
import { MeterEnFlujo } from "@/components/flujos/meter-en-flujo";
import { BloquearContacto } from "@/components/contacts/bloquear-contacto";
import { NotesEditor } from "@/components/inbox/notes-editor";
import { ChatPane } from "@/components/inbox/chat-pane";
import { RealtimeRefresh } from "@/components/ui/realtime-refresh";
import { ConversationAssignmentControl } from "@/components/inbox/conversation-assignment-control";
import { ConversationDetailsSheet } from "@/components/inbox/conversation-details-sheet";
import { AccionesDelChat } from "@/components/inbox/acciones-de-chat";
import { ConversationWindowStatus } from "@/components/inbox/conversation-window-status";
import { ConversationFollowupsToggle } from "@/components/inbox/conversation-followups-toggle";
import { ContactBlockedNotice } from "@/components/inbox/contact-blocked-notice";
import { AiHandoffNotice } from "@/components/inbox/ai-handoff-notice";
import { ConversationAiToggle } from "@/components/inbox/conversation-ai-toggle";
import { getWorkspaceId, IMPERSONATION_COOKIE } from "@/lib/workspace";
import { cookies } from "next/headers";
import { listWorkspaceAgents } from "@/lib/agents";
import { isPhoneNumber } from "@/lib/whatsapp/identity";
import { isPlatformAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { vendedorActivo } from "@/lib/vendedores/ventas";
import { EspacioDelClienteCard, type EspacioDelCliente, type InvitacionPendiente } from "@/components/inbox/espacio-del-cliente";
import { invitacionesPendientesDeContacto } from "@/lib/billing/invitaciones-pendientes";
import { noSePuedeUsar } from "@/lib/whatsapp/limite-plantilla";

/**
 * Cuantos mensajes se pintan en el chat.
 *
 * Tiene que quedar POR DEBAJO del tope de PostgREST (1.000 filas): al pedir
 * mas, la respuesta se corta sin avisar y nadie se entera de que faltan.
 */
const MENSAJES_EN_PANTALLA = 400;


export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);

  // Estas consultas no dependen unas de otras: en serie eran una docena de
  // viajes encadenados a Supabase y la pagina no empezaba a pintarse hasta que
  // terminaba el ultimo. En paralelo cuestan lo que la mas lenta.
  const [
    { data: conversation },
    { data: messages },
    { data: allTags },
    { data: workspaceChannels },
    agents,
    { data: aiAgents },
    { data: allAutomations },
    { data: quickReplies },
    { data: approvedTemplates },
    { data: cambiosDeAsesor },
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select(
        "id, contact_id, last_read_at, assigned_agent_id, ad_source_id, ad_headline, ad_body, followups_enabled, ai_handoff_requested, ai_manually_paused, whatsapp_account_id, contacts(name, wa_id, username, notes, likely_blocked, bloqueado_el, contact_tags(tag_id, tags(excludes_followups)))"
      )
      .eq("id", id)
      .eq("workspace_id", workspaceId ?? "")
      .maybeSingle(),
    // Se piden los MAS RECIENTES y luego se les da la vuelta para pintarlos.
    //
    // Antes se pedian todos en orden ascendente y sin limite. PostgREST corta
    // en 1.000 filas (PGRST_DB_MAX_ROWS) sin avisar, asi que una conversacion
    // mas larga devolvia los 1.000 mensajes MAS VIEJOS y se quedaba congelada
    // en el pasado: lo que reporto tusrepuestos.com.co el 2 oct 2026 con el
    // chat de whirlpool, parado aunque los mensajes nuevos si estaban
    // guardados. Pidiendo los ultimos, pasar de 1.000 deja de romper nada.
    supabase
      .from("messages")
      .select(
        "id, direction, body, caption, status, message_type, media_url, media_mime_type, error_detail, wa_message_id, context_wa_message_id, sent_from_app, buttons, created_at, entregado_el, leido_el, sent_by_user_id, origen, via_automation_id"
      )
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(MENSAJES_EN_PANTALLA),
    supabase
      .from("tags")
      .select("id, name, color")
      .eq("workspace_id", workspaceId ?? "")
      .order("name"),
    // Only worth showing "respondiendo desde X" once there's more than one
    // number to disambiguate between.
    workspaceId
      ? supabase
          .from("whatsapp_accounts")
          .select("id, label, display_phone_number, waba_id")
          .eq("workspace_id", workspaceId)
      : Promise.resolve({ data: [] as { id: string; label: string | null; display_phone_number: string; waba_id: string }[] }),
    listWorkspaceAgents(supabase, workspaceId),
    workspaceId
      ? supabase.from("ai_agents").select("is_active, whatsapp_account_id").eq("workspace_id", workspaceId)
      : Promise.resolve({ data: [] as { is_active: boolean; whatsapp_account_id: string | null }[] }),
    // All active automations, not just the ones triggered by this contact's
    // tags — the chat's floating menu lets an agent fire any flow manually,
    // same idea as quick replies but reusing automation flows.
    supabase
      .from("automations")
      .select("id, name")
      .eq("workspace_id", workspaceId ?? "")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("quick_replies")
      .select("id, name")
      .eq("workspace_id", workspaceId ?? "")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("templates")
      .select("id, meta_template_name, language, body_text, header_format, header_text, header_media_url, buttons, variables_origen, waba_id")
      .eq("workspace_id", workspaceId ?? "")
      .eq("status", "APPROVED")
      .eq("created_via", "crm")
      .order("meta_template_name"),
    // Cambios de asesor del chat (migracion 0203): se pintan entre los mensajes.
    supabase
      .from("conversacion_asignaciones")
      .select("id, de_nombre, a_nombre, a_agente, por_nombre, por_usuario, created_at")
      .eq("conversation_id", id)
      .order("created_at")
      .limit(100),
  ]);

  if (!conversation) notFound();

  const contact = conversation.contacts as unknown as {
    name: string | null;
    wa_id: string;
    username: string | null;
    notes: string | null;
    likely_blocked: boolean;
    bloqueado_el: string | null;
    contact_tags: { tag_id: string; tags: { excludes_followups: boolean } | null }[];
  };
  // Solo el administrador de la plataforma: qué espacio compró este contacto
  // (migración 0096). Para cualquier otro usuario la función devuelve vacío.
  let espaciosDelCliente: EspacioDelCliente[] = [];
  let invitacionesPendientes: InvitacionPendiente[] = [];
  // Las herramientas de soporte (registrar pago, demo, espacio del cliente)
  // solo aplican en el espacio propio del administrador: en "modo soporte"
  // se ocultan para ver exactamente lo mismo que ve el cliente.
  const enModoSoporte = !!(await cookies()).get(IMPERSONATION_COOKIE)?.value;
  const esAdmin = !enModoSoporte && (await isPlatformAdmin(supabase));
  // Vendedor (migracion 0158): registra la venta con el comprobante, solo si el chat es suyo.
  let esVendedorDelChat = false;
  if (!esAdmin && !enModoSoporte) {
    const {
      data: { user: usuario },
    } = await supabase.auth.getUser();
    esVendedorDelChat =
      !!usuario &&
      conversation.assigned_agent_id === usuario.id &&
      !!(await vendedorActivo(createAdminClient(), usuario.id));
  }
  // El vendedor ve, de SUS clientes, lo mismo que el administrador: el espacio
  // que compro y los enlaces de registro pendientes (migraciones 0158 y 0159).
  if (esVendedorDelChat) {
    const [{ data }, invitaciones] = await Promise.all([
      supabase.rpc("admin_espacio_de_contacto", { p_contact_id: conversation.contact_id }),
      invitacionesPendientesDeContacto(supabase, conversation.contact_id),
    ]);
    espaciosDelCliente = (data ?? []) as EspacioDelCliente[];
    invitacionesPendientes = invitaciones;
  }
  if (esAdmin) {
    const [{ data }, invitaciones] = await Promise.all([
      supabase.rpc("admin_espacio_de_contacto", { p_contact_id: conversation.contact_id }),
      invitacionesPendientesDeContacto(supabase, conversation.contact_id),
    ]);
    espaciosDelCliente = (data ?? []) as EspacioDelCliente[];
    invitacionesPendientes = invitaciones;
  }

  // Mensual / semestral / anual, solo para el administrador en su propio espacio.
  const ciclo = esAdmin ? ((await cargarCiclos(supabase))[contact.wa_id] ?? null) : null;

  // Frio, tibio, caliente o pago (migracion 0168). Sin fila, el espacio no usa etapas.
  const { data: lead } = await supabase.from("lead_etapas").select("etapa").eq("contact_id", conversation.contact_id).maybeSingle();
  const etapaDelLead = esEtapa(lead?.etapa) ? lead.etapa : null;

  const assignedTagIds = contact.contact_tags.map((ct) => ct.tag_id);
  const excludedFromFollowupsByTag = contact.contact_tags.some((ct) => ct.tags?.excludes_followups);

  const channel =
    (workspaceChannels?.length ?? 0) > 1
      ? workspaceChannels?.find((c) => c.id === conversation.whatsapp_account_id) ?? null
      : null;

  // Un agente por linea (0118): manda el de esta linea; si no tiene, el general.
  const agenteDeEsteChat =
    (aiAgents ?? []).find((a) => a.whatsapp_account_id === conversation.whatsapp_account_id) ??
    (aiAgents ?? []).find((a) => !a.whatsapp_account_id) ??
    null;
  // Con agente vendedor (0169) cada chat tiene su interruptor, aunque este apagado:
  // asi se puede dejar un chat por fuera antes de encenderlo.
  const { data: agenteVendedor } = await createAdminClient().from("agente_vendedor").select("workspace_id").eq("workspace_id", workspaceId ?? "").maybeSingle();
  // Tambien si la IA esta conversando en un bloque de un flujo, que no depende del
  // boton del agente: el equipo tiene que poder apagarla en este chat.
  const hasActiveAiAgent =
    !!agenteDeEsteChat?.is_active || !!agenteVendedor || (await contactoEnBloqueDeIa(createAdminClient(), conversation.contact_id));

  // Solo las plantillas de la WABA de la linea por la que va esta
  // conversacion (migracion 0106); con una sola WABA son todas.
  const wabaDeLaLinea = workspaceChannels?.find((c) => c.id === conversation.whatsapp_account_id)?.waba_id;
  const plantillasDeLaLinea = (approvedTemplates ?? [])
    .filter((t) => !wabaDeLaLinea || !t.waba_id || t.waba_id === wabaDeLaLinea)
    // Ver la nota en la lista de campañas: las que se pasan del limite no se
    // ofrecen porque el envio falla siempre.
    .filter((t) => !noSePuedeUsar(t.body_text));

  // Only write when there's something new to mark read — an unconditional
  // update on every render would re-trigger the conversations-table realtime
  // subscription that refreshes this same page, looping forever.
  // Vienen del mas nuevo al mas viejo; el chat los pinta al reves.
  // Quien envio cada mensaje (0165): nombre de cada persona del equipo que aparece.
  const {
    data: { user: quienMira },
  } = await supabase.auth.getUser();
  const yo = quienMira?.id ?? null;
  const idsRemitentes = [...new Set((messages ?? []).map((m) => m.sent_by_user_id as string | null).filter((x): x is string => !!x))];
  const nombresRemitentes = new Map<string, string>();
  // El administrador de la plataforma sale como "💎 Team Bybluee" (en su espacio y en
  // modo soporte); quien escribio sin ser del espacio, tambien.
  const deSoporte = new Set<string>();
  if (idsRemitentes.length) {
    const [{ data: miembrosDelEspacio }, { data: adminsPlataforma }] = await Promise.all([
      createAdminClient().from("workspace_members").select("user_id").eq("workspace_id", workspaceId ?? "").in("user_id", idsRemitentes),
      createAdminClient().from("platform_admins").select("user_id").in("user_id", idsRemitentes),
    ]);
    const miembros = new Set((miembrosDelEspacio ?? []).map((x) => x.user_id as string));
    for (const uid of idsRemitentes) if (!miembros.has(uid)) deSoporte.add(uid);
    for (const a of adminsPlataforma ?? []) deSoporte.add(a.user_id as string);
    const adminRemitentes = createAdminClient();
    await Promise.all(
      idsRemitentes.map(async (uid) => {
        const { data: u } = await adminRemitentes.auth.admin.getUserById(uid);
        const meta = u.user?.user_metadata as { full_name?: string } | undefined;
        nombresRemitentes.set(uid, meta?.full_name?.trim() || u.user?.email?.split("@")[0] || "Equipo");
      })
    );
  }
  const mensajesEnOrden = [...(messages ?? [])]
    .reverse()
    .map((m) => ({ ...m, remitente: remitenteDe(m, nombresRemitentes, yo, deSoporte) }));
  const hayMasAntiguos = (messages?.length ?? 0) >= MENSAJES_EN_PANTALLA;

  const lastMessage = mensajesEnOrden[mensajesEnOrden.length - 1];
  const hasUnread =
    !!lastMessage &&
    (!conversation.last_read_at || new Date(lastMessage.created_at) > new Date(conversation.last_read_at));

  // Segunda ronda: lo unico que necesitaba conocer la conversacion primero.
  // Tambien va en paralelo entre si.
  // Flujos activos que aceptan entrada manual: son los unicos que tiene
  // sentido ofrecerle al agente en el chat.
  const { data: flujosManuales } = await supabase
    .from("flujos")
    .select("id, nombre, flujo_disparadores!inner(tipo)")
    .eq("workspace_id", workspaceId ?? "")
    .eq("activo", true)
    .eq("flujo_disparadores.tipo", "manual")
    .order("nombre");
  // Para la barra flotante del chat: si hay flujos activos pero ninguno con
  // entrada manual, el boton explica que falta en vez de no aparecer.
  const { count: flujosActivos } = await supabase
    .from("flujos")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId ?? "")
    .eq("activo", true);
  const flujosParaElChat = (flujosManuales ?? []).map((f) => ({ id: f.id as string, nombre: f.nombre as string }));

  const [{ data: automations }] = await Promise.all([
    assignedTagIds.length > 0
      ? supabase
          .from("automations")
          .select("id, name, is_active")
          .eq("workspace_id", workspaceId ?? "")
          .eq("trigger_type", "tag_added")
          // Una automatizacion puede escuchar varias etiquetas: aqui interesa
          // si alguna de las suyas coincide con alguna del contacto.
          .overlaps("trigger_tag_ids", assignedTagIds)
      : Promise.resolve({ data: [] as { id: string; name: string; is_active: boolean }[] }),
    // La marca manual de "no leido" (0185) NO se limpia aqui: esta pagina se
    // vuelve a pintar con cada refresco (incluido el de marcarla), y la
    // borraba en el acto. La limpia el chat al abrirse (ChatPane).
    hasUnread
      ? supabase
          .from("conversations")
          .update({ last_read_at: new Date().toISOString() })
          .eq("id", id)
      : Promise.resolve(null),
  ]);

  const lastInboundAt =
    (messages ?? [])
      .filter((m) => m.direction === "in")
      .reduce<string | null>(
        (latest, m) => (!latest || m.created_at > latest ? m.created_at : latest),
        null
      );

  return (
    <div className="flex h-full w-full min-w-0 flex-1">
      <RealtimeRefresh
        table="messages"
        filter={`conversation_id=eq.${id}`}
        channelName={`messages-${id}`}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-border">
        <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-3 sm:px-5 sm:py-4">
          <Link
            href="/dashboard/inbox"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground lg:hidden"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${claseAvatar(ciclo, "bg-primary/15 text-primary")}`}>
            {(contact.name ?? contact.wa_id).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {isPhoneNumber(contact.wa_id) ? contact.wa_id : contact.username ? `@${contact.username}` : "Usuario"}
              {contact.name && <span className="text-muted"> · {contact.name}</span>}
            </p>
            <ConversationWindowStatus lastInboundAt={lastInboundAt} />
            {channel && (
              <p className="truncate text-xs text-muted">
                Respondiendo desde {channel.label || channel.display_phone_number}
                {channel.label ? ` · ${channel.display_phone_number}` : ""}
              </p>
            )}
            {assignedTagIds.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1 lg:hidden">
                {(allTags ?? [])
                  .filter((tag) => assignedTagIds.includes(tag.id))
                  .map((tag) => (
                    <span
                      key={tag.id}
                      className="rounded-full px-1.5 py-0.5 text-[9px] font-medium leading-none text-white"
                      style={{ backgroundColor: tag.color }}
                    >
                      {tag.name}
                    </span>
                  ))}
              </div>
            )}
          </div>
          <AccionesDelChat
            conversationId={conversation.id}
            contactId={conversation.contact_id}
            nombre={contact.name}
            telefono={contact.wa_id}
          />
          <ConversationDetailsSheet
            contactName={contact.name}
            contactWaId={contact.wa_id}
            conversationId={conversation.id}
            contactId={conversation.contact_id}
            agents={agents}
            assignedAgentId={conversation.assigned_agent_id}
            allTags={allTags ?? []}
            assignedTagIds={assignedTagIds}
            notes={contact.notes}
            automations={automations ?? []}
            likelyBlocked={contact.likely_blocked}
            bloqueado={Boolean(contact.bloqueado_el)}
            aiHandoffRequested={conversation.ai_handoff_requested}
            hasActiveAiAgent={hasActiveAiAgent}
            aiManuallyPaused={conversation.ai_manually_paused}
            followupsEnabled={conversation.followups_enabled}
            excludedFromFollowupsByTag={excludedFromFollowupsByTag}
            adSourceId={conversation.ad_source_id}
            adHeadline={conversation.ad_headline}
            adBody={conversation.ad_body}
            espaciosDelCliente={espaciosDelCliente}
            invitacionesPendientes={invitacionesPendientes}
            contactIdAdmin={esAdmin || esVendedorDelChat ? conversation.contact_id : undefined}
            ciclo={ciclo}
            etapa={etapaDelLead}
          />
        </div>

        <ChatPane
          conversationId={id}
          contactId={conversation.contact_id}
          contactName={contact.name?.trim() || contact.wa_id}
          messages={mensajesEnOrden}
          cambiosDeAsesor={cambiosDeAsesor ?? []}
          hayMasAntiguos={hayMasAntiguos}
          quickReplies={quickReplies ?? []}
          automations={allAutomations ?? []}
          flujos={flujosParaElChat}
          otrosFlujosActivos={Math.max(0, (flujosActivos ?? 0) - flujosParaElChat.length)}
          approvedTemplates={plantillasDeLaLinea}
          esAdmin={esAdmin}
          puedeRegistrarVenta={esVendedorDelChat}
        />
      </div>

      <aside className="hidden w-72 shrink-0 overflow-y-auto bg-surface p-5 lg:block">
        {/* Una sola linea (inicial · nombre · numero) para liberar alto en el panel. */}
        <div className="flex items-center gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-semibold ${claseAvatar(ciclo, "bg-primary/15 text-primary")}`}>
            {(contact.name ?? contact.wa_id).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span className="min-w-0 truncate">{contact.name ?? (isPhoneNumber(contact.wa_id) ? contact.wa_id : "Usuario")}</span>
              <EtiquetaCiclo ciclo={ciclo} />
            </p>
            <p className="truncate text-xs text-muted">
              {isPhoneNumber(contact.wa_id) ? contact.wa_id : contact.username ? `@${contact.username} (sin número)` : "Usuario (sin número)"}
            </p>
            {etapaDelLead && <EtapaDelLead contactId={conversation.contact_id} etapa={etapaDelLead} />}
          </div>
        </div>

        <EspacioDelClienteCard
          espacios={espaciosDelCliente}
          invitaciones={invitacionesPendientes}
          contactId={esAdmin || esVendedorDelChat ? conversation.contact_id : undefined}
          enlaceAlAdmin={esAdmin}
        />

        {contact.likely_blocked && <ContactBlockedNotice contactId={conversation.contact_id} />}
        {(conversation.ai_handoff_requested || conversation.ai_manually_paused) && (
          <AiHandoffNotice
            conversationId={conversation.id}
            aiRequested={conversation.ai_handoff_requested}
          />
        )}

        {conversation.ad_source_id && (
          <div className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
              <Megaphone size={13} />
              Vino de un anuncio de Meta Ads
            </p>
            {conversation.ad_headline && (
              <p className="mt-1 text-xs text-foreground">{conversation.ad_headline}</p>
            )}
            {conversation.ad_body && (
              <p className="mt-0.5 text-xs text-muted">{conversation.ad_body}</p>
            )}
          </div>
        )}

        {agents.length > 0 && (
          <div className="mt-6">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
              Asignado a
            </p>
            <ConversationAssignmentControl
              conversationId={conversation.id}
              agents={agents}
              assignedAgentId={conversation.assigned_agent_id}
            />
          </div>
        )}

        {hasActiveAiAgent && (
          <div className="mt-6">
            <ConversationAiToggle
              conversationId={conversation.id}
              manuallyPaused={conversation.ai_manually_paused}
            />
          </div>
        )}

        <div className="mt-6">
          <ConversationFollowupsToggle
            conversationId={conversation.id}
            enabled={conversation.followups_enabled}
            excludedByTag={excludedFromFollowupsByTag}
          />
        </div>

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
            Etiquetas
          </p>
          <ContactTagPicker
            contactId={conversation.contact_id}
            allTags={allTags ?? []}
            assignedTagIds={assignedTagIds}
          />
        </div>

        {(flujosManuales ?? []).length > 0 && (
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Flujos</p>
              <MeterEnFlujo
                contactId={conversation.contact_id}
                conversationId={conversation.id}
                flujos={(flujosManuales ?? []).map((f) => ({ id: f.id as string, nombre: f.nombre as string }))}
              />
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Mete a este contacto a un flujo. Mientras esté dentro, las automatizaciones y el agente de IA no
              le responden.
            </p>
          </div>
        )}

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Bloqueo</p>
          <BloquearContacto
            contactId={conversation.contact_id}
            bloqueado={Boolean(contact.bloqueado_el)}
            nombre={contact.name || contact.wa_id}
          />
        </div>

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
            Notas
          </p>
          <NotesEditor contactId={conversation.contact_id} initialNotes={contact.notes} />
        </div>

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
            Automatizaciones activas
          </p>
          {automations && automations.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {automations.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                >
                  <Zap size={12} className={a.is_active ? "text-success" : "text-muted"} />
                  {a.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Ninguna automatización activa para este contacto.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
