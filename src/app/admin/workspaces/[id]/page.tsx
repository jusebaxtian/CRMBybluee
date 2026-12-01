import { notFound } from "next/navigation";
import { LimiteApiAdmin } from "@/components/admin/limite-api-admin";
import { ModuloApiAdmin } from "@/components/admin/modulo-api-admin";
import { MODULO_API } from "@/lib/api-publica/permisos";
import { LIMITE_POR_DEFECTO } from "@/lib/api-publica/autenticar";
import Link from "next/link";
import { ArrowLeft, LogIn } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAccess, startImpersonation } from "@/app/actions/admin";
import { WorkspaceAdminEditor } from "@/components/admin/workspace-admin-editor";
import { EditClientFields } from "@/components/admin/edit-client-fields";
import { NotifyActivationButton } from "@/components/admin/notify-activation-button";
import { ClienteEnMiChat, type ClienteDeEspacio } from "@/components/admin/cliente-en-mi-chat";
import { PagosDelCliente, type PagoDelCliente } from "@/components/admin/pagos-del-cliente";
import { DatosLegalesAdmin } from "@/components/admin/datos-legales-admin";
import { ReferidosDelEspacio } from "@/components/admin/referidos-del-espacio";
import { BloqueoIp, type IpDelEspacio } from "@/components/admin/bloqueo-ip";
import { toPublicUrl } from "@/lib/supabase/config";
import { getActivationTemplateConfig } from "@/app/actions/admin-whatsapp";
import { limiteDeNumeros } from "@/lib/whatsapp/limite-numeros";
import { limiteDeAgentes } from "@/lib/agentes/limite-agentes";

export default async function AdminWorkspaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, name, status, plan_id, trial_ends_at, created_at, signup_ip, phone, extra_whatsapp_numbers, extra_agents, razon_social, documento_tipo, documento_numero, direccion, datos_legales_el")
    .eq("id", id)
    .maybeSingle();

  if (!workspace) notFound();

  const { data: sameIpWorkspaces } = workspace.signup_ip
    ? await supabase
        .from("workspaces")
        .select("id, name")
        .eq("signup_ip", workspace.signup_ip)
        .neq("id", id)
    : { data: [] };

  await logAdminAccess(id);

  const { data: plans } = await supabase.from("plans").select("id, name").order("name");
  const currentPlanName = plans?.find((p) => p.id === workspace.plan_id)?.name ?? "";
  const activationConfig = await getActivationTemplateConfig();

  const [{ count: contactsCount }, { count: conversationsCount }, { count: membersCount }] =
    await Promise.all([
      supabase.from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", id),
      supabase
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", id),
      supabase
        .from("workspace_members")
        .select("user_id", { count: "exact", head: true })
        .eq("workspace_id", id),
    ]);

  // A workspace can have more than one number now — this admin summary
  // shows the first connected one; see /dashboard/settings for the full list.
  const { data: whatsappAccounts } = await supabase
    .from("whatsapp_accounts")
    .select("display_phone_number, status")
    .eq("workspace_id", id)
    .order("connected_at");
  const whatsappAccount = whatsappAccounts?.[0] ?? null;
  const whatsappAccountCount = whatsappAccounts?.length ?? 0;

  const { data: recentAccess } = await supabase
    .from("admin_access_logs")
    .select("accessed_at")
    .eq("workspace_id", id)
    .order("accessed_at", { ascending: false })
    .limit(5);

  const limiteNumeros = await limiteDeNumeros(supabase, id);
  const { data: ajusteApi } = await createAdminClient().from("api_ajustes").select("limite_por_minuto").eq("workspace_id", id).maybeSingle();
  const limiteApi = (ajusteApi?.limite_por_minuto as number | undefined) ?? LIMITE_POR_DEFECTO;

  // Modulo de API: viene en el plan o se habilita solo para este espacio (0162).
  const [{ data: apiEnPlan }, { data: apiAparte }] = await Promise.all([
    workspace.plan_id
      ? supabase.from("plan_modules").select("module_key").eq("plan_id", workspace.plan_id).eq("module_key", MODULO_API).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("workspace_modulos_extra").select("module_key").eq("workspace_id", id).eq("module_key", MODULO_API).maybeSingle(),
  ]);

  // Vencimiento actual para el formulario: prueba -> trial_ends_at; si no,
  // la suscripcion activa mas lejana.
  const { data: suscripcionVigente } = await supabase
    .from("subscriptions")
    .select("current_period_end")
    .eq("workspace_id", id)
    .eq("status", "active")
    .order("current_period_end", { ascending: false })
    .limit(1)
    .maybeSingle();
  const venceIso = workspace.status === "trialing" ? workspace.trial_ends_at : suscripcionVigente?.current_period_end ?? null;
  const venceEl = venceIso ? new Date(venceIso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) : "";
  const planAgents = (await limiteDeAgentes(supabase, id)).plan;

  const { data: owner } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", id)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  let ownerEmail: string | null = null;
  let lastSignInAt: string | null = null;
  if (owner?.user_id) {
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.getUserById(owner.user_id);
    ownerEmail = data.user?.email ?? null;
    lastSignInAt = data.user?.last_sign_in_at ?? null;
  }

  // Con quién habló el administrador para vender este espacio (0096).
  const { data: clienteRows } = await supabase.rpc("admin_cliente_de_espacio", { p_workspace_id: id });
  // Hasta 5 contactos: el principal primero (0191).
  const contactosDelEspacio = (clienteRows ?? []) as ClienteDeEspacio[];

  // Solo los pagos aprobados: son los que de verdad entraron. Los pendientes
  // y rechazados se ven en la pantalla de Pagos, donde se aprueban.
  const { data: pagosAprobados } = await supabase
    .from("payments")
    .select("id, provider, amount_cents, currency, created_at, reviewed_at, proof_path")
    .eq("workspace_id", id)
    .eq("status", "approved")
    .order("created_at", { ascending: false });

  const adminStorage = createAdminClient();
  const pagos: PagoDelCliente[] = await Promise.all(
    (pagosAprobados ?? []).map(async (p) => {
      let proofUrl: string | null = null;
      if (p.proof_path) {
        const { data } = await adminStorage.storage.from("payment-proofs").createSignedUrl(p.proof_path, 60 * 10);
        // La URL firmada se arma con la base interna del servidor; hay que
        // pasarla a la publica o el enlace no abre desde el navegador.
        proofUrl = data?.signedUrl ? toPublicUrl(data.signedUrl) : null;
      }
      return {
        id: p.id as string,
        provider: p.provider as string,
        amount_cents: Number(p.amount_cents),
        currency: (p.currency as string) ?? "COP",
        fecha: ((p.reviewed_at as string | null) ?? (p.created_at as string)),
        proofUrl,
      };
    })
  );

  const daysSinceLastSignIn = lastSignInAt
    ? Math.max(0, Math.floor((Date.now() - new Date(lastSignInAt).getTime()) / (1000 * 60 * 60 * 24)))
    : null;

  // IPs conocidas de la cuenta y si estan bloqueadas (0196).
  const { data: ipsData } = await supabase.rpc("admin_ips_de_espacio", { p_workspace: workspace.id });
  const ipsDelEspacio = ((ipsData ?? []) as IpDelEspacio[]).map((i) => ({ ip: i.ip, fuentes: i.fuentes, ultima: i.ultima, bloqueada: !!i.bloqueada }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Link href="/admin" className="text-muted hover:text-foreground">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="flex-1 text-2xl font-semibold text-foreground">{workspace.name}</h1>
        <form action={startImpersonation.bind(null, workspace.id)}>
          <button
            type="submit"
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
          >
            <LogIn size={14} />
            Entrar como este cliente
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-border bg-surface p-5">
        <p className="mb-4 text-sm font-medium text-foreground">Datos del cliente</p>
        <EditClientFields
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          workspacePhone={workspace.phone}
          extraNumbers={workspace.extra_whatsapp_numbers ?? 0}
          planAgents={planAgents}
          extraAgents={workspace.extra_agents ?? 0}
          planNumbers={limiteNumeros.plan}
          ownerId={owner?.user_id ?? null}
          ownerEmail={ownerEmail}
          createdAt={workspace.created_at}
          venceEl={venceEl}
        />
        <div className="mt-4 border-t border-border pt-4">
          <NotifyActivationButton
            workspaceId={workspace.id}
            phone={workspace.phone}
            planName={currentPlanName}
            username={workspace.name}
            email={ownerEmail ?? ""}
            hasTemplateConfig={!!activationConfig}
          />
        </div>
        <DatosLegalesAdmin
          workspaceId={workspace.id}
          registrados={!!workspace.datos_legales_el}
          inicial={{
            razonSocial: workspace.razon_social ?? "",
            tipo: workspace.documento_tipo ?? "NIT",
            numero: workspace.documento_numero ?? "",
            direccion: workspace.direccion ?? "",
          }}
        />
        <ModuloApiAdmin workspaceId={workspace.id} incluidoEnPlan={!!apiEnPlan} habilitadoAparte={!!apiAparte} />
        <LimiteApiAdmin workspaceId={workspace.id} inicial={limiteApi} />
        <PagosDelCliente pagos={pagos} sinDocumento={!workspace.datos_legales_el} />
        <BloqueoIp workspaceId={workspace.id} ips={ipsDelEspacio} />
      </div>

      <ClienteEnMiChat workspaceId={workspace.id} contactos={contactosDelEspacio} />

      <ReferidosDelEspacio workspaceId={workspace.id} />

      <WorkspaceAdminEditor
        workspaceId={workspace.id}
        currentPlanId={workspace.plan_id}
        currentStatus={workspace.status}
        plans={plans ?? []}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
        <StatCard label="Contactos" value={contactsCount ?? 0} />
        <StatCard label="Conversaciones" value={conversationsCount ?? 0} />
        <StatCard label="Usuarios" value={membersCount ?? 0} />
        <StatCard
          label="WhatsApp"
          value={
            whatsappAccount
              ? (whatsappAccount.display_phone_number ?? "Conectado") +
                (whatsappAccountCount > 1 ? ` (+${whatsappAccountCount - 1} más)` : "")
              : "No conectado"
          }
        />
        <StatCard
          label="Última conexión"
          value={
            lastSignInAt
              ? `${new Date(lastSignInAt).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })} · hace ${daysSinceLastSignIn} día(s)`
              : "Nunca"
          }
        />
      </div>

      <div className="rounded-xl border border-border bg-surface p-5">
        <p className="mb-2 text-sm font-medium text-foreground">IP de registro</p>
        <p className="text-sm text-muted">{workspace.signup_ip ?? "No registrada"}</p>
        {sameIpWorkspaces && sameIpWorkspaces.length > 0 && (
          <div className="mt-3">
            <p className="mb-2 text-xs font-medium text-warning">
              ⚠ Otros {sameIpWorkspaces.length} workspace(s) se registraron desde esta misma IP:
            </p>
            <ul className="flex flex-col gap-1">
              {sameIpWorkspaces.map((w) => (
                <li key={w.id}>
                  <Link
                    href={`/admin/workspaces/${w.id}`}
                    className="text-xs text-primary hover:underline"
                  >
                    {w.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-surface p-5">
        <p className="mb-3 text-sm font-medium text-foreground">
          Registro de accesos de soporte (últimos 5)
        </p>
        {recentAccess && recentAccess.length > 0 ? (
          <ul className="flex flex-col gap-1 text-xs text-muted">
            {recentAccess.map((a, i) => (
              <li key={i}>{new Date(a.accessed_at).toLocaleString("es-CO")}</li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">Sin accesos registrados aún.</p>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}
