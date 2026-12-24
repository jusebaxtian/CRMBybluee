import { createClient } from "@/lib/supabase/server";
import { FilaTutorial, NuevoTutorialForm, type TutorialAdmin } from "@/components/admin/tutorial-form";
import Link from "next/link";
import { FilaCurso, NuevoCursoForm, type CursoAdmin } from "@/components/admin/curso-form";

export default async function AdminTutorialesPage() {
  const supabase = await createClient();

  const [{ data: tutoriales }, { data: cursos }, { count: pendientes }] = await Promise.all([
    supabase
      .from("tutoriales")
      .select("id, titulo, descripcion, url, modulo, duracion, orden, activo, curso_id, en_bienvenida, para_conectar")
      .order("orden")
      .order("created_at"),
    supabase
      .from("cursos")
      .select("id, titulo, descripcion, portada_url, precio_cents, currency, datos_transferencia, activo, orden, compra_repetible")
      .order("orden")
      .order("created_at"),
    supabase.from("curso_compras").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const opcionesCurso = (cursos ?? []).map((c) => ({ id: c.id, titulo: c.titulo }));
  const cursosConCuenta: CursoAdmin[] = (cursos ?? []).map((c) => ({
    ...c,
    lecciones: (tutoriales ?? []).filter((t) => t.curso_id === c.id).length,
  }));

  // Lo mismo que ve el cliente al primer ingreso (ver app/dashboard/layout.tsx).
  const elegidos = (tutoriales ?? []).filter((t) => t.en_bienvenida && t.activo);
  const enBienvenida = elegidos.length > 0 ? elegidos : (tutoriales ?? []).filter((t) => t.activo && !t.curso_id).slice(0, 3);

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="mb-1 text-lg font-semibold text-foreground">Ventana de bienvenida</h2>
        <p className="mb-3 text-xs text-muted">
          Es el aviso que ve el cliente la primera vez que entra a la plataforma. Para cambiar los videos, edita una capacitación (lápiz)
          y marca o desmarca <strong>Mostrar en la ventana de bienvenida</strong>. Máximo 3.
        </p>
        {enBienvenida.length === 0 ? (
          <p className="text-sm text-muted">No hay capacitaciones activas: la ventana no se muestra.</p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {enBienvenida.map((t, i) => (
              <li key={t.id} className="flex items-center gap-2 text-sm text-foreground">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                  {i + 1}
                </span>
                {t.titulo}
              </li>
            ))}
          </ol>
        )}
        {elegidos.length === 0 && enBienvenida.length > 0 && (
          <p className="mt-3 text-[11px] text-muted">
            Aún no has elegido ninguno: se muestran los 3 primeros incluidos según el número de Orden.
          </p>
        )}
      </div>

      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="mb-1 text-lg font-semibold text-foreground">Nuevo curso de pago</h2>
        <p className="mb-4 text-xs text-muted">
          El cliente lo ve en <strong>Capacitaciones</strong> con su portada y precio, y paga por la pasarela o por transferencia.
        </p>
        <NuevoCursoForm />
      </div>

      {cursosConCuenta.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <p className="border-b border-border px-5 py-3 text-sm font-semibold text-foreground">Cursos</p>
          {cursosConCuenta.map((c) => (
            <FilaCurso key={c.id} c={c} />
          ))}
        </div>
      )}

      <p className="rounded-xl border border-border bg-surface px-5 py-3 text-sm text-muted">
        Las compras de cursos se revisan y aprueban en{" "}
        <Link href="/admin/payments#compras-de-cursos" className="font-medium text-primary hover:underline">
          Pagos
        </Link>
        {(pendientes ?? 0) > 0 && <span className="ml-2 rounded-full bg-warning/20 px-2 py-0.5 text-[11px] text-warning">{pendientes} por revisar</span>}
      </p>

      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="mb-1 text-lg font-semibold text-foreground">Nueva capacitación</h2>
        <p className="mb-4 text-xs text-muted">
          Sin curso queda como capacitación incluida para todos. Si eliges un curso, será una lección de pago.
        </p>
        <NuevoTutorialForm cursos={opcionesCurso} />
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {(tutoriales ?? []).length === 0 && <p className="px-5 py-6 text-sm text-muted">Aún no hay capacitaciones.</p>}
        {((tutoriales ?? []) as TutorialAdmin[]).map((t) => (
          <FilaTutorial key={t.id} t={t} cursos={opcionesCurso} />
        ))}
      </div>
    </div>
  );
}
