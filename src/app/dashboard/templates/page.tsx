import { FileText, MousePointerClick, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SyncTemplatesButton } from "@/components/templates/sync-templates-button";
import { CreateTemplateForm } from "@/components/templates/create-template-form";
import { getWorkspaceId } from "@/lib/workspace";
import { requireModule } from "@/lib/entitlements";
import { DeleteTemplateButton } from "@/components/templates/delete-template-button";
import { TemplatePreview } from "@/components/templates/template-preview";
import { TemplateHeaderMediaUpload } from "@/components/templates/template-header-media-upload";
import { ProbarPlantilla } from "@/components/templates/probar-plantilla";
import { EmparejarExistente } from "@/components/templates/emparejar-existente";
import { opcionesDeWaba, wabasDelEspacio } from "@/lib/whatsapp/wabas";
import type { VariableDePlantilla, VariablePersonalizada } from "@/lib/contactos/variables";
import { noSePuedeUsar, quedaJusto, motivoDelExceso, avisoDeMargenJusto } from "@/lib/whatsapp/limite-plantilla";

const statusLabel: Record<string, string> = {
  APPROVED: "Aprobada",
  PENDING: "Pendiente",
  REJECTED: "Rechazada",
  DELETED: "Eliminada",
};
const statusColor: Record<string, string> = {
  APPROVED: "text-success border-success bg-success/10",
  PENDING: "text-warning border-warning bg-warning/10",
  REJECTED: "text-red-400 border-red-400 bg-red-400/10",
  DELETED: "text-muted border-border line-through",
};
const headerFormatLabel: Record<string, string> = {
  TEXT: "Encabezado de texto",
  IMAGE: "Encabezado con imagen",
  VIDEO: "Encabezado con video",
  DOCUMENT: "Encabezado con documento",
};

export default async function TemplatesPage() {
  const supabase = await createClient();
  const workspaceId = await getWorkspaceId(supabase);
  await requireModule(supabase, workspaceId, "templates");

  // Las tres columnas propias: el emparejamiento de variables las ofrece por
  // su nombre real ("Fecha de la cita"), no como "Columna 2".
  const { data: propias } = await supabase
    .from("variables_personalizadas")
    .select("indice, nombre, tipo")
    .eq("workspace_id", workspaceId ?? "")
    .order("indice");

  const { data: templates } = await supabase
    .from("templates")
    .select(
      "id, meta_template_name, language, category, status, body_text, variable_count, variables_origen, header_format, header_text, header_media_url, buttons, waba_id"
    )
    .eq("workspace_id", workspaceId ?? "")
    // Solo se muestran/usan plantillas creadas desde el formulario del CRM —
    // una creada directo en Meta Business Manager y traída por sincronizar
    // queda oculta hasta que se recree aquí. Ver migración 0075.
    .eq("created_via", "crm")
    // Eliminadas quedan como fila DELETED (no se pueden borrar del todo si
    // una campaña pasada las referencia — ver deleteTemplate()), pero no
    // deben mostrarse en ningún listado, ni siquiera tachadas aquí.
    .neq("status", "DELETED")
    // Más reciente creada primero.
    .order("created_at", { ascending: false });

  // Con lineas en varias WABAs, cada plantilla muestra a cual pertenece y el
  // formulario pide para cual se crea (migracion 0106).
  const wabas = opcionesDeWaba(await wabasDelEspacio(supabase, workspaceId));
  const lineasDeWaba = new Map(wabas.map((w) => [w.wabaId, w.lineas]));
  const variasWabas = wabas.length > 1;

  // Una por linea, para elegir desde cual sale la prueba de cada plantilla.
  const { data: lineas } = await supabase
    .from("whatsapp_accounts")
    .select("id, waba_id, label, display_phone_number")
    .eq("workspace_id", workspaceId ?? "")
    .neq("status", "frozen")
    .order("connected_at");

  return (
    <div className="flex flex-col gap-6">

      <div className="rounded-[13px] border border-border bg-surface p-6">
        <h2 className="mb-4 text-sm font-semibold text-foreground">Crear nueva plantilla</h2>
        <CreateTemplateForm wabas={wabas} propias={(propias ?? []) as VariablePersonalizada[]} />
      </div>

      <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
        Para poder usar una plantilla en campañas o automatizaciones, debe crearse desde este
        formulario. Las plantillas creadas directamente en Meta Business Manager no se muestran
        ni se pueden usar aquí — créala arriba para que quede disponible.
      </div>

      <div className="rounded-[13px] border border-border bg-surface p-5">
        <SyncTemplatesButton />
        <p className="mt-2 text-xs text-muted">
          Sincroniza para traer el estado más reciente de aprobación de las plantillas creadas
          desde aquí (no trae plantillas creadas directo en Meta Business Manager).
        </p>
      </div>

      {!templates || templates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[13px] border border-border bg-surface p-16 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface-hover text-muted">
            <FileText size={22} />
          </div>
          <h2 className="font-dash-ui text-[15px] font-semibold text-foreground">
            Todavía no tienes plantillas
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted">
            Crea tu primera plantilla arriba, o sincroniza las que ya existan en Meta.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => {
            const headerFormat = t.header_format as "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | null;
            const buttons = t.buttons as { type: "URL" | "QUICK_REPLY"; text: string; url?: string }[] | null;
            // Aprobada por Meta pero inservible: el cuerpo se pasa del limite
            // al reemplazar las variables, asi que el envio siempre falla.
            const pasadaDeLargo = noSePuedeUsar(t.body_text);
            const justa = quedaJusto(t.body_text);
            const lineasDePrueba = (lineas ?? [])
              .filter((l) => !t.waba_id || l.waba_id === t.waba_id)
              .map((l) => ({ id: l.id as string, nombre: l.label ? `${l.label} · ${l.display_phone_number}` : l.display_phone_number }));
            const faltaArchivo = !!headerFormat && headerFormat !== "TEXT" && !t.header_media_url;
            const sePuedeProbar = t.status === "APPROVED" && !pasadaDeLargo && !faltaArchivo && lineasDePrueba.length > 0;
            return (
              <div key={t.id} className="flex flex-col rounded-[13px] border border-border bg-surface p-5">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{t.meta_template_name}</p>
                    <p className="text-xs text-muted">
                      {t.language} · {t.category ?? "—"}
                    </p>
                    {variasWabas && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-primary">
                        <Smartphone size={11} />
                        {lineasDeWaba.get(t.waba_id) ?? "Línea ya no conectada"}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        statusColor[t.status] ?? "text-muted border-border"
                      }`}
                    >
                      {statusLabel[t.status] ?? t.status}
                    </span>
                    {pasadaDeLargo && (
                      <span className="shrink-0 rounded-full border border-red-400 bg-red-400/10 px-2 py-0.5 text-[11px] font-medium text-red-400">
                        No se puede usar
                      </span>
                    )}
                    {justa && (
                      <span className="shrink-0 rounded-full border border-amber-400 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-400">
                        Queda justa
                      </span>
                    )}
                  </div>
                </div>

                {pasadaDeLargo && (
                  <p className="mb-3 rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-2 text-[11px] text-foreground">
                    🚫 Aprobada por Meta, pero no se puede usar: {motivoDelExceso(t.body_text)} Mientras siga así, no
                    aparece para elegir en campañas, automatizaciones ni seguimientos, porque todos los envíos
                    fallarían. Créala de nuevo con el cuerpo más corto.
                  </p>
                )}
                {justa && (
                  <p className="mb-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[11px] text-foreground">
                    ⚠️ {avisoDeMargenJusto(t.body_text)}
                  </p>
                )}
                {t.status === "PENDING" && (
                  <p className="mb-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
                    ⚠️ En revisión por Meta. La aprobación es un proceso de Meta y puede tardar entre 24 y 48 horas.
                  </p>
                )}
                <TemplatePreview
                  headerFormat={headerFormat}
                  headerText={t.header_text}
                  headerMediaUrl={t.header_media_url}
                  bodyText={t.body_text}
                  buttons={buttons}
                />

                {headerFormat && headerFormat !== "TEXT" && !t.header_media_url && (
                  <div className="mt-3">
                    <TemplateHeaderMediaUpload templateId={t.id} headerFormat={headerFormat} />
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {headerFormat && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                      {headerFormatLabel[headerFormat] ?? headerFormat}
                    </span>
                  )}
                  {t.variable_count > 0 && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                      {t.variable_count} variable{t.variable_count > 1 ? "s" : ""}
                    </span>
                  )}
                  {buttons && buttons.length > 0 && (
                    <span className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                      <MousePointerClick size={11} />
                      {buttons.length} botón{buttons.length > 1 ? "es" : ""}
                    </span>
                  )}
                </div>

                <EmparejarExistente
                  templateId={t.id}
                  variableCount={t.variable_count}
                  emparejamiento={t.variables_origen as VariableDePlantilla[] | null}
                  propias={(propias ?? []) as VariablePersonalizada[]}
                />

                {t.status !== "DELETED" && (
                  <div className="mt-3 flex flex-col items-start gap-3 border-t border-border pt-3">
                    {sePuedeProbar && (
                      <ProbarPlantilla
                        templateId={t.id}
                        workspaceId={workspaceId ?? ""}
                        bodyText={t.body_text}
                        variableCount={t.variable_count ?? 0}
                        emparejamiento={t.variables_origen as VariableDePlantilla[] | null}
                        buttons={buttons}
                        propias={(propias ?? []) as VariablePersonalizada[]}
                        lineas={lineasDePrueba}
                      />
                    )}
                    <DeleteTemplateButton templateId={t.id} templateName={t.meta_template_name} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
