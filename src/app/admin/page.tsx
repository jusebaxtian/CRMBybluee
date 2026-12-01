import { Users, CreditCard, Clock, AlertTriangle, Plug, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ClientesTabla } from "@/components/admin/clientes-tabla";

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string }>;
}) {
  await searchParams; // los filtros ahora viven en el cliente (ClientesTabla)
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: workspaces } = await supabase
    .from("workspaces")
    .select(
      "id, name, phone, status, ever_activated, access_disabled, created_at, trial_ends_at, signup_ip, plan_id, plans(name)"
    )
    .order("created_at", { ascending: false });

  const { data: connectedAccounts } = await supabase.from("whatsapp_accounts").select("workspace_id");
  // Contacto de la bandeja del administrador que compró cada espacio (0096).
  const { data: clientes } = await supabase.rpc("admin_clientes_de_espacios");
  const clientePorWorkspace = new Map(
    ((clientes ?? []) as { workspace_id: string; contact_name: string | null; wa_id: string }[]).map((c) => [
      c.workspace_id,
      c.contact_name ?? c.wa_id,
    ])
  );
  const connectedWorkspaceIds = new Set((connectedAccounts ?? []).map((a) => a.workspace_id));

  // IPs bloqueadas (0196): la lista marca la cuenta cuya IP de registro esta bloqueada.
  const { data: ipsBloqueadas } = await supabase.from("ips_bloqueadas").select("ip, workspace_id");
  const ipBloqueada = new Set((ipsBloqueadas ?? []).map((b) => b.ip as string));
  const espacioConBloqueo = new Set((ipsBloqueadas ?? []).map((b) => b.workspace_id as string | null).filter(Boolean) as string[]);
  const ipCounts = new Map<string, number>();
  for (const w of workspaces ?? []) {
    if (w.signup_ip) ipCounts.set(w.signup_ip, (ipCounts.get(w.signup_ip) ?? 0) + 1);
  }

  // Antes: por cada espacio, 2 consultas + 1 llamada al servicio de auth
  // (getUserById), y GoTrue las atiende casi en serie: ~2 s con 25 clientes.
  // Ahora: dueños y suscripciones en una consulta cada una, y un solo
  // listUsers para correos y ultimo acceso (~150 ms).
  const ids = (workspaces ?? []).map((w) => w.id);
  const [{ data: owners }, { data: subs }, { data: usersPage }, { data: planesLista }] = await Promise.all([
    supabase.from("workspace_members").select("workspace_id, user_id").in("workspace_id", ids).eq("role", "owner"),
    supabase
      .from("subscriptions")
      .select("workspace_id, current_period_end")
      .in("workspace_id", ids)
      .eq("status", "active")
      .order("current_period_end", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    supabase.from("plans").select("id, name").order("name"),
  ]);
  const ownerPor = new Map((owners ?? []).map((o) => [o.workspace_id, o.user_id]));
  // Ordenadas por vencimiento descendente: la primera de cada espacio es la vigente.
  const subPor = new Map<string, string>();
  for (const sub of subs ?? []) if (!subPor.has(sub.workspace_id)) subPor.set(sub.workspace_id, sub.current_period_end);
  const userPor = new Map((usersPage?.users ?? []).map((u) => [u.id, u]));

  const rows = (workspaces ?? []).map((w) => {
    const ownerId = ownerPor.get(w.id);
    const usuario = ownerId ? userPor.get(ownerId) : undefined;
    const email = usuario?.email ?? "—";
    // Nombre de la persona (lo captura el registro en user_metadata.full_name).
    const fullName = (usuario?.user_metadata?.full_name as string | undefined)?.trim() || null;
    const lastSignInAt: string | null = usuario?.last_sign_in_at ?? null;
    const subscription = subPor.has(w.id) ? { current_period_end: subPor.get(w.id)! } : null;

      const plan = w.plans as unknown as { name: string } | null;

      return {
        id: w.id,
        name: w.name,
        email,
        fullName,
        plan: plan?.name ?? "—",
        planId: (w.plan_id as string | null) ?? null,
        status: w.status,
        everActivated: w.ever_activated,
        accessDisabled: w.access_disabled,
        createdAt: w.created_at,
        renewalDate: subscription?.current_period_end ?? w.trial_ends_at ?? null,
        phone: w.phone ?? null,
        cliente: clientePorWorkspace.get(w.id) ?? null,
        hasWhatsapp: connectedWorkspaceIds.has(w.id),
        signupIp: w.signup_ip,
        sharedIp: w.signup_ip ? (ipCounts.get(w.signup_ip) ?? 0) > 1 : false,
        ipBloqueada: (!!w.signup_ip && ipBloqueada.has(w.signup_ip)) || espacioConBloqueo.has(w.id),
        lastSignInAt,
      };
  });

  // KPI cards always reflect all-time totals, independent of the date/email
  // filters above (which only affect the table below) — use those filters
  // to narrow down to a specific period if needed.
  const totalClients = rows.length;
  const activePaidClients = rows.filter((r) => r.status === "active").length;
  const trialingClients = rows.filter((r) => r.status === "trialing").length;
  const unpaidClients = rows.filter((r) => r.status === "past_due").length;

  // Con el cliente normal, RLS evalua una funcion por cada una de las ~36k
  // filas de messages y el conteo tarda 3 s; el admin ya esta verificado en
  // el layout, asi que va con la clave de servicio (20 ms).
  const [{ count: connectedWhatsappCount }, { count: sentMessagesCount }] = await Promise.all([
    admin.from("whatsapp_accounts").select("id", { count: "exact", head: true }),
    admin.from("messages").select("id", { count: "exact", head: true }).eq("direction", "out"),
  ]);

  const kpis = [
    { label: "Total clientes", value: totalClients, icon: Users, color: "text-blue-400 bg-blue-400/15" },
    { label: "Clientes activos con pago", value: activePaidClients, icon: CreditCard, color: "text-success bg-success/15" },
    { label: "Clientes en periodo de prueba", value: trialingClients, icon: Clock, color: "text-warning bg-warning/15" },
    { label: "Clientes sin pago", value: unpaidClients, icon: AlertTriangle, color: "text-red-400 bg-red-400/15" },
    { label: "APIs de WhatsApp conectadas", value: connectedWhatsappCount ?? 0, icon: Plug, color: "text-purple-400 bg-purple-400/15" },
    { label: "Mensajes enviados", value: sentMessagesCount ?? 0, icon: Send, color: "text-primary bg-primary/15" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Workspaces</h1>
        <p className="text-sm text-muted">{rows.length} cliente(s) registrados</p>
      </div>

      <p className="-mb-3 text-[11px] text-muted">Totales acumulados; el filtro de abajo solo acota la tabla.</p>
      {/* Tarjetas compactas: icono, cifra y etiqueta en una sola fila. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="flex items-center gap-2.5 rounded-[11px] border border-border bg-surface px-3 py-2">
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${color}`}>
              <Icon size={15} />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight text-foreground">{value.toLocaleString("es-CO")}</p>
              <p className="truncate text-[11px] leading-tight text-muted" title={label}>
                {label}
              </p>
            </div>
          </div>
        ))}
      </div>

      <ClientesTabla rows={rows} plans={planesLista ?? []} />
    </div>
  );
}
