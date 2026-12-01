import { redirect } from "next/navigation";
import { LifeBuoy, LogIn, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { esEquipoSoporte } from "@/lib/admin";
import { entrarComoSoporte } from "@/app/actions/equipo-soporte";

/**
 * Soporte a clientes (0195, 1 dic 2026): el equipo de soporte busca un cliente y
 * entra a su espacio en modo soporte. La lista se lee con la llave de servicio
 * DESPUES de comprobar que quien pide esta en el equipo de soporte.
 */

const ESTADOS: Record<string, string> = {
  active: "Activa",
  trialing: "Prueba",
  past_due: "Vencida",
  canceled: "Cancelada",
};

export default async function SoportePage({ searchParams }: { searchParams: Promise<{ q?: string; error?: string }> }) {
  const { q, error } = await searchParams;
  const supabase = await createClient();
  if (!(await esEquipoSoporte(supabase))) redirect("/dashboard");

  const busqueda = (q ?? "").trim().slice(0, 80);
  let consulta = createAdminClient()
    .from("workspaces")
    .select("id, name, phone, status, plans(name)")
    .order("created_at", { ascending: false })
    .limit(60);
  if (busqueda) {
    const limpio = busqueda.replace(/[%,()]/g, " ");
    consulta = consulta.or(`name.ilike.%${limpio}%,phone.ilike.%${limpio.replace(/\D/g, "") || limpio}%`);
  }
  const { data: espacios } = await consulta;

  return (
    <div className="mx-auto max-w-4xl p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
          <LifeBuoy size={20} />
        </span>
        <div>
          <h1 className="text-xl font-semibold text-foreground">Soporte a clientes</h1>
          <p className="text-sm text-muted">Busca el cliente y entra a su espacio para ayudarle. Cada entrada queda registrada.</p>
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error">No se pudo entrar a ese espacio. Inténtalo de nuevo.</p>
      )}

      <form className="relative mt-5" action="/dashboard/soporte">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          name="q"
          defaultValue={busqueda}
          placeholder="Nombre del negocio o teléfono"
          className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground outline-none focus:border-primary"
        />
      </form>

      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-surface">
        {(espacios ?? []).length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">No hay clientes con esa búsqueda.</p>
        ) : (
          <ul>
            {(espacios ?? []).map((e) => {
              const plan = (Array.isArray(e.plans) ? e.plans[0] : e.plans) as { name: string } | null;
              const entrar = entrarComoSoporte.bind(null, e.id as string);
              return (
                <li key={e.id as string} className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{e.name as string}</p>
                    <p className="text-xs text-muted">
                      {plan?.name ?? "Sin plan"} · {ESTADOS[e.status as string] ?? (e.status as string)}
                      {e.phone ? ` · ${e.phone as string}` : ""}
                    </p>
                  </div>
                  <form action={entrar}>
                    <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover">
                      <LogIn size={13} /> Entrar
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
