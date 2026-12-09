import { createAdminClient } from "@/lib/supabase/admin";
import {
  DURACION_ONBOARDING_DIAS,
  PASOS_ONBOARDING,
  cuerpoConNombre,
  estadoOnboarding,
  type PasoOnboarding,
} from "@/lib/onboarding/pasos";
import { CheckCircle2, CircleDollarSign, Clock, Flame, PlaySquare, Send, Snowflake, Sun, Trophy, Wifi } from "lucide-react";

export const dynamic = "force-dynamic";

type FilaCliente = {
  contactId: string;
  nombre: string;
  telefono: string;
  pagoEl: Date;
  tieneLinea: boolean;
};

/** Clientes que llegaron a Pagó dentro de la duración del onboarding, con si ya conectaron su línea. */
async function clientesEnOnboarding(ahora: Date): Promise<FilaCliente[]> {
  const admin = createAdminClient();
  const desde = new Date(ahora.getTime() - (DURACION_ONBOARDING_DIAS + 1) * 86_400_000).toISOString();
  const { data: leads } = await admin
    .from("lead_etapas")
    .select("contact_id, pago_el, contacts(name, wa_id), workspaces!inner(usa_etapas)")
    .eq("etapa", "pago")
    .eq("workspaces.usa_etapas", true)
    .gte("pago_el", desde)
    .order("pago_el", { ascending: false });
  const filas = (leads ?? []) as unknown as {
    contact_id: string;
    pago_el: string;
    contacts: { name: string | null; wa_id: string | null } | null;
  }[];
  if (filas.length === 0) return [];

  const ids = filas.map((f) => f.contact_id);
  const { data: espacios } = await admin.from("workspaces").select("id, cliente_contact_id").in("cliente_contact_id", ids);
  const espacioDe = new Map<string, string[]>();
  for (const e of espacios ?? []) {
    const lista = espacioDe.get(e.cliente_contact_id as string) ?? [];
    lista.push(e.id as string);
    espacioDe.set(e.cliente_contact_id as string, lista);
  }
  const todos = [...espacioDe.values()].flat();
  const conLinea = new Set<string>();
  if (todos.length > 0) {
    const { data: lineas } = await admin.from("whatsapp_accounts").select("workspace_id").in("workspace_id", todos);
    for (const l of lineas ?? []) conLinea.add(l.workspace_id as string);
  }

  return filas.map((f) => ({
    contactId: f.contact_id,
    nombre: f.contacts?.name?.trim() || "Sin nombre",
    telefono: f.contacts?.wa_id ?? "",
    pagoEl: new Date(f.pago_el),
    tieneLinea: (espacioDe.get(f.contact_id) ?? []).some((id) => conLinea.has(id)),
  }));
}

const ETAPAS_DEL_EMBUDO = [
  { nombre: "Frío", Icono: Snowflake, clase: "text-info" },
  { nombre: "Tibio", Icono: Sun, clase: "text-warning" },
  { nombre: "Caliente", Icono: Flame, clase: "text-error" },
  { nombre: "Pagó", Icono: Trophy, clase: "text-success" },
];

function etiquetaDia(dia: number) {
  return dia === 0 ? "Día 0 · al pagar" : `Día ${dia}`;
}

export default async function OnboardingPage() {
  const ahora = new Date();
  const clientes = await clientesEnOnboarding(ahora);
  const conEstado = clientes.map((c) => ({ ...c, estado: estadoOnboarding(c.pagoEl, ahora, c.tieneLinea) }));
  const esperando = new Map<string, number>();
  for (const c of conEstado) {
    const clave = c.estado.siguiente?.paso.clave;
    if (clave) esperando.set(clave, (esperando.get(clave) ?? 0) + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Encabezado */}
      <div className="rounded-xl border border-border bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Onboarding de postventa</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Cuando un lead pasa a <strong className="text-foreground">Pagó</strong>, recibe por WhatsApp una ruta de {PASOS_ONBOARDING.length} mensajes en{" "}
              {DURACION_ONBOARDING_DIAS} días: le enseña a arrancar con los videos gratis de Capacitaciones y, en el momento justo, le ofrece los
              Servicios de Pago (ingeniero, usuarios y números adicionales, pauta).
            </p>
          </div>
          <span className="rounded-full border border-warning/40 bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
            Diseño · envío apagado
          </span>
        </div>

        {/* Embudo: el onboarding arranca donde termina la venta */}
        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
          {ETAPAS_DEL_EMBUDO.map(({ nombre, Icono, clase }) => (
            <span key={nombre} className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-foreground">
                <Icono size={15} className={clase} />
                {nombre}
              </span>
              <span className="text-muted">→</span>
            </span>
          ))}
          <span className="flex items-center gap-1.5 rounded-lg border border-primary/50 bg-primary/10 px-3 py-1.5 font-medium text-primary">
            <Send size={15} />
            Onboarding ({PASOS_ONBOARDING.length} mensajes)
          </span>
        </div>
      </div>

      {/* Línea de tiempo */}
      <div className="rounded-xl border border-border bg-surface p-6">
        <h3 className="mb-5 text-base font-semibold text-foreground">La ruta, mensaje por mensaje</h3>
        <ol className="relative flex flex-col gap-6 border-l-2 border-border pl-6">
          {PASOS_ONBOARDING.map((p, i) => (
            <PasoVisual key={p.clave} paso={p} numero={i + 1} esperando={esperando.get(p.clave) ?? 0} />
          ))}
          <li className="relative">
            <span className="absolute -left-[33px] flex h-4 w-4 items-center justify-center rounded-full bg-success" />
            <p className="text-sm font-medium text-foreground">Fin del onboarding</p>
            <p className="text-xs text-muted">Desde aquí sigue el Plan de fidelidad normal (vencimientos y renovación).</p>
          </li>
        </ol>
      </div>

      {/* Reglas */}
      <div className="rounded-xl border border-border bg-surface p-6">
        <h3 className="mb-3 text-base font-semibold text-foreground">Reglas</h3>
        <ul className="grid gap-2 text-sm text-muted md:grid-cols-2">
          <li>• Arranca cuando el lead pasa a <strong className="text-foreground">Pagó</strong> (pago aprobado o etiqueta de plan).</li>
          <li>• Solo entran los que lleguen a Pagó después de encenderlo: no se le escribe de golpe a los clientes viejos.</li>
          <li>• Se detiene si el lead pasa a No interesado o Inactivo.</li>
          <li>• Un mensaje por día, nunca el mismo día que uno del Plan de fidelidad, entre 9:00 y 18:00.</li>
          <li>• El paso &quot;Conecta tu WhatsApp&quot; se salta si el cliente ya tiene su línea conectada.</li>
          <li>• Sin precios en el mensaje: los precios se ven en Servicios de Pago, dentro de Capacitaciones.</li>
          <li>• Quien toca &quot;Quiero un ingeniero&quot;, &quot;Quiero pauta&quot; o &quot;Necesito ayuda&quot; pasa a un asesor con su etiqueta.</li>
          <li>• Sale por la línea de Ventas con plantillas aprobadas por Meta (los primeros días casi siempre hay ventana de 24 h abierta).</li>
        </ul>
      </div>

      {/* Quiénes estarían en la ruta hoy */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <p className="text-sm font-semibold text-foreground">Clientes que hoy estarían en el onboarding ({conEstado.length})</p>
          <p className="text-xs text-muted">
            Llegaron a Pagó en los últimos {DURACION_ONBOARDING_DIAS} días. Es una simulación: mientras el envío esté apagado no se les escribe.
          </p>
        </div>
        {conEstado.length === 0 && <p className="px-5 py-6 text-sm text-muted">Nadie llegó a Pagó en estos días.</p>}
        {conEstado.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Cliente</th>
                  <th className="px-5 py-2 font-medium">Pagó</th>
                  <th className="px-5 py-2 font-medium">Avance</th>
                  <th className="px-5 py-2 font-medium">Siguiente mensaje</th>
                  <th className="px-5 py-2 font-medium">Línea</th>
                </tr>
              </thead>
              <tbody>
                {conEstado.map((c) => (
                  <tr key={c.contactId} className="border-t border-border">
                    <td className="px-5 py-2">
                      <p className="text-foreground">{c.nombre}</p>
                      <p className="text-xs text-muted">{c.telefono}</p>
                    </td>
                    <td className="px-5 py-2 text-muted">
                      {c.pagoEl.toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short" })} · día {c.estado.dias}
                    </td>
                    <td className="px-5 py-2 text-muted">
                      {c.estado.hechos} de {PASOS_ONBOARDING.filter((p) => !(p.condicion === "sin_linea_conectada" && c.tieneLinea)).length}
                    </td>
                    <td className="px-5 py-2">
                      {c.estado.siguiente ? (
                        <span className="text-foreground">
                          {c.estado.siguiente.paso.titulo}{" "}
                          <span className="text-xs text-muted">
                            {c.estado.siguiente.enDias === 0 ? "(hoy)" : `(en ${c.estado.siguiente.enDias} d)`}
                          </span>
                        </span>
                      ) : (
                        <span className="text-success">Terminó</span>
                      )}
                    </td>
                    <td className="px-5 py-2">
                      {c.tieneLinea ? (
                        <span className="text-xs text-success">Conectada</span>
                      ) : (
                        <span className="text-xs text-warning">Sin conectar</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function PasoVisual({ paso, numero, esperando }: { paso: PasoOnboarding; numero: number; esperando: number }) {
  return (
    <li className="relative">
      <span className="absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
        {numero}
      </span>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Explicación */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 rounded-full bg-surface-hover px-2.5 py-0.5 text-xs text-muted">
              <Clock size={12} />
              {etiquetaDia(paso.dia)}
            </span>
            <h4 className="text-sm font-semibold text-foreground">{paso.titulo}</h4>
            {esperando > 0 && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{esperando} en espera</span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted">{paso.objetivo}</p>

          {paso.condicion === "sin_linea_conectada" && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-warning">
              <Wifi size={13} /> Solo si todavía no conectó su número
            </p>
          )}

          {paso.videos.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">Videos gratis</p>
              <div className="flex flex-wrap gap-1.5">
                {paso.videos.map((v) => (
                  <span key={v} className="flex items-center gap-1 rounded-md border border-info/30 bg-info/10 px-2 py-0.5 text-xs text-info">
                    <PlaySquare size={12} />
                    {v}
                  </span>
                ))}
              </div>
            </div>
          )}

          {paso.ofrece.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">Se ofrece (de pago)</p>
              <div className="flex flex-wrap gap-1.5">
                {paso.ofrece.map((s) => (
                  <span key={s} className="flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs text-warning">
                    <CircleDollarSign size={12} />
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="mt-3 text-xs text-muted">
            Plantilla <code className="text-foreground">{paso.plantilla}</code> · {paso.categoria === "UTILITY" ? "Utilidad" : "Marketing"}
          </p>
        </div>

        {/* Vista previa del mensaje como en WhatsApp */}
        <div className="rounded-xl bg-[#0b141a] p-3">
          <div className="rounded-lg rounded-tl-none bg-[#005c4b] px-3 py-2 text-[13px] leading-snug text-white shadow">
            <p className="whitespace-pre-line">{cuerpoConNombre(paso, "Carlos")}</p>
            <p className="mt-1 text-right text-[10px] text-white/60">9:00 a. m.</p>
          </div>
          <div className="mt-1 flex flex-col gap-1">
            {paso.botones.map((b) => (
              <span
                key={b.texto}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[#1f2c34] py-1.5 text-[13px] font-medium text-[#53bdeb]"
              >
                {b.tipo === "enlace" ? "↗" : <CheckCircle2 size={13} />}
                {b.texto}
              </span>
            ))}
          </div>
        </div>
      </div>
    </li>
  );
}
