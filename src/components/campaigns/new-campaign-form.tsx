"use client";

import { useActionState, useEffect, useState } from "react";
import { VistaPreviaPlantilla, type PlantillaParaVista } from "@/components/templates/vista-previa-plantilla";
import { Info, Users } from "lucide-react";
import { createCampaign, updateCampaign, uploadCampaignMedia, previewAudienceCount, limiteDeEnvio } from "@/app/actions/campaigns";
import { evaluarLimite, type LimiteDeLinea } from "@/lib/campaigns/limite-envio";
import { esEtapa, ESTILO_ETAPA, ETAPAS } from "@/lib/leads/etapas";
import { textoDelRango } from "@/lib/leads/meses";
import type { EtapaFecha } from "@/lib/campaigns/audience";
import { costoEstimadoCop, esCategoriaConocida, NOMBRE_CATEGORIA, TARIFA_PLANTILLA_COP } from "@/lib/whatsapp/costo-plantilla";

type Template = PlantillaParaVista & { status: string; waba_id?: string; category?: string | null };
type Tag = { id: string; name: string; excludes_followups: boolean };
type WhatsAppAccountOption = { id: string; label: string | null; display_phone_number: string; waba_id?: string };
type SendType = "template" | "free_text";
type MediaKind = "" | "image" | "video" | "audio" | "document";

const mediaAccept: Record<Exclude<MediaKind, "">, string> = {
  image: "image/jpeg,image/png",
  video: "video/mp4,video/quicktime,video/webm,video/3gpp,.mov,.mkv,.avi",
  audio: "audio/aac,audio/mp4,audio/mpeg,audio/amr,audio/ogg,.mp3,.m4a,.ogg,.amr",
  document: "application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt",
};

export type CampaignInitialValues = {
  name: string;
  sendType: SendType;
  templateId: string | null;
  messageBody: string | null;
  mediaUrl: string | null;
  mediaFilename: string | null;
  includeTagIds: string[];
  excludeTagIds: string[];
  etapas?: string[];
  asignadoId?: string | null;
  /** Fecha en que llego a una etapa, desde Admin > Leads (0210). */
  etapaFecha?: EtapaFecha | null;
  createdFrom: string | null;
  createdTo: string | null;
  scheduledAt: string | null; // ISO
  whatsappAccountId: string | null;
};

// Local (browser) datetime for a <input type="datetime-local"> from an ISO string.
function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function NewCampaignForm({
  templates,
  tags,
  whatsappAccounts = [],
  mode = "create",
  campaignId,
  initialValues,
  usaEtapas = false,
  etapasIniciales = [],
  asesores = [],
  asignadoInicial = "",
  etapaFechaInicial = null,
}: {
  templates: Template[];
  tags: Tag[];
  whatsappAccounts?: WhatsAppAccountOption[];
  mode?: "create" | "edit";
  campaignId?: string;
  initialValues?: CampaignInitialValues;
  /** Solo en los espacios con etapas de leads (migracion 0168). */
  usaEtapas?: boolean;
  /** Etapa ya elegida al venir desde Admin > Leads. */
  etapasIniciales?: string[];
  /** Asesores del espacio, para enviar solo a los asignados de uno (0179). */
  asesores?: { id: string; nombre: string }[];
  /** Asesor ya elegido al venir desde Admin > Leads. */
  asignadoInicial?: string;
  /** Rango de fechas de Admin > Leads (por ejemplo, un mes). */
  etapaFechaInicial?: EtapaFecha | null;
}) {
  const boundAction = mode === "edit" && campaignId ? updateCampaign.bind(null, campaignId) : createCampaign;
  const [state, action, pending] = useActionState(boundAction, undefined);

  const [whatsappAccountId, setWhatsappAccountId] = useState(
    initialValues?.whatsappAccountId ?? whatsappAccounts[0]?.id ?? ""
  );
  const [sendType, setSendType] = useState<SendType>(initialValues?.sendType ?? "template");

  // Las plantillas pertenecen a la cuenta de WhatsApp Business (WABA) de la
  // linea, no al espacio: solo se ofrecen las de la linea elegida. Con una
  // sola WABA la lista es la misma de siempre.
  const wabaElegida = whatsappAccounts.find((a) => a.id === whatsappAccountId)?.waba_id;
  const plantillasDeLinea = wabaElegida
    ? templates.filter((t) => !t.waba_id || t.waba_id === wabaElegida)
    : templates;
  const lineaElegida = whatsappAccounts.find((a) => a.id === whatsappAccountId);
  // La plantilla que se ve en la vista previa. Al cambiar de linea el selector se reinicia, asi que
  // la eleccion solo vale para la linea en la que se hizo.
  const [eleccion, setEleccion] = useState<{ waba: string | undefined; id: string } | null>(null);
  const plantillaMostrada =
    (eleccion && eleccion.waba === wabaElegida ? plantillasDeLinea.find((t) => t.id === eleccion.id) : undefined) ??
    plantillasDeLinea.find((t) => t.id === initialValues?.templateId) ??
    plantillasDeLinea[0];
  const [mediaKind, setMediaKind] = useState<MediaKind>("");
  const [mediaUrl, setMediaUrl] = useState(initialValues?.mediaUrl ?? "");
  const [mediaFilename, setMediaFilename] = useState(initialValues?.mediaFilename ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [includeTagIds, setIncludeTagIds] = useState<string[]>(initialValues?.includeTagIds ?? []);
  const [excludeTagIds, setExcludeTagIds] = useState<string[]>(initialValues?.excludeTagIds ?? []);
  const [etapas, setEtapas] = useState<string[]>(initialValues?.etapas ?? etapasIniciales);
  const [asignadoId, setAsignadoId] = useState<string>(initialValues?.asignadoId ?? asignadoInicial);
  const fechaInicial = initialValues?.etapaFecha ?? etapaFechaInicial;
  const [etapaFechaDe, setEtapaFechaDe] = useState<string>(fechaInicial?.de ?? "frio");
  const [etapaDesde, setEtapaDesde] = useState(fechaInicial?.desde ?? "");
  const [etapaHasta, setEtapaHasta] = useState(fechaInicial?.hasta ?? "");
  const [createdFrom, setCreatedFrom] = useState(initialValues?.createdFrom ?? "");
  const [createdTo, setCreatedTo] = useState(initialValues?.createdTo ?? "");
  const [sendMode, setSendMode] = useState<"now" | "schedule">(initialValues?.scheduledAt ? "schedule" : "now");
  const [scheduledAt, setScheduledAt] = useState(toLocalInputValue(initialValues?.scheduledAt ?? null));

  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [countLoading, setCountLoading] = useState(false);

  // Limite de envios de Meta de la linea elegida (se consulta al cambiar de linea).
  const [limiteLinea, setLimiteLinea] = useState<LimiteDeLinea | null>(null);
  useEffect(() => {
    let vigente = true;
    setLimiteLinea(null);
    limiteDeEnvio(whatsappAccountId || null)
      .then((l) => vigente && setLimiteLinea(l))
      .catch(() => vigente && setLimiteLinea({ tipo: "desconocido" }));
    return () => {
      vigente = false;
    };
  }, [whatsappAccountId]);
  const evaluacion =
    sendType === "template" && limiteLinea && audienceCount !== null && !countLoading
      ? evaluarLimite(limiteLinea, audienceCount)
      : null;
  const excedeLimite = evaluacion?.estado === "excede";
  const fmt = (x: number) => x.toLocaleString("es-CO");

  function toggleTag(list: string[], setList: (ids: string[]) => void, tagId: string) {
    setList(list.includes(tagId) ? list.filter((id) => id !== tagId) : [...list, tagId]);
  }

  // Live recipient counter — recomputes whenever any audience filter
  // changes, using the exact same resolution logic the real send uses.
  useEffect(() => {
    const formData = new FormData();
    formData.set("sendType", sendType);
    includeTagIds.forEach((id) => formData.append("includeTagIds", id));
    excludeTagIds.forEach((id) => formData.append("excludeTagIds", id));
    etapas.forEach((e) => formData.append("etapas", e));
    if (asignadoId) formData.set("asignadoId", asignadoId);
    if (etapaDesde || etapaHasta) {
      formData.set("etapaFechaDe", etapaFechaDe);
      formData.set("etapaDesde", etapaDesde);
      formData.set("etapaHasta", etapaHasta);
    }
    if (createdFrom) formData.set("createdFrom", createdFrom);
    if (createdTo) formData.set("createdTo", createdTo);

    setCountLoading(true);
    const timeout = setTimeout(() => {
      previewAudienceCount(formData)
        .then((result) => setAudienceCount("count" in result && typeof result.count === "number" ? result.count : null))
        .finally(() => setCountLoading(false));
    }, 350);
    return () => clearTimeout(timeout);
  }, [sendType, includeTagIds, excludeTagIds, etapas, asignadoId, etapaFechaDe, etapaDesde, etapaHasta, createdFrom, createdTo]);

  async function handleFile(file: File, kind: Exclude<MediaKind, "">) {
    setUploading(true);
    setUploadError(null);
    const formData = new FormData();
    formData.set("file", file);
    formData.set("mediaKind", kind);
    const result = await uploadCampaignMedia(formData);
    setUploading(false);
    if ("error" in result) {
      setUploadError(result.error ?? "No se pudo subir el archivo.");
      return;
    }
    setMediaUrl(result.url);
    setMediaFilename(result.filename);
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="sendType" value={sendType} />
      <input type="hidden" name="whatsappAccountId" value={whatsappAccountId} />
      <input type="hidden" name="mediaUrl" value={mediaUrl} />
      <input type="hidden" name="mediaFilename" value={mediaFilename} />
      <input type="hidden" name="sendMode" value={sendMode} />

      <div>
        <label htmlFor="name" className="mb-1 block text-sm font-medium text-muted">
          Nombre de la campaña
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          defaultValue={initialValues?.name ?? ""}
          className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
        />
      </div>

      {whatsappAccounts.length > 1 && (
        <div>
          <label className="mb-1 block text-sm font-medium text-muted">Enviar desde</label>
          <select
            value={whatsappAccountId}
            onChange={(e) => setWhatsappAccountId(e.target.value)}
            className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
          >
            {whatsappAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label || "Sin nombre"} · {a.display_phone_number}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="mb-1 block text-sm font-medium text-muted">Tipo de envío</label>
        <select
          value={sendType}
          onChange={(e) => setSendType(e.target.value as SendType)}
          className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
        >
          <option value="template">Plantilla aprobada</option>
          <option value="free_text">Mensaje libre (sin plantilla)</option>
        </select>
      </div>

      {sendType === "template" ? (
        <div>
          <label htmlFor="templateId" className="mb-1 block text-sm font-medium text-muted">
            Plantilla
          </label>
          {plantillasDeLinea.length === 0 ? (
            <p className="text-sm text-red-400">
              {templates.length > 0 && lineaElegida
                ? `La línea ${lineaElegida.display_phone_number} no tiene plantillas aprobadas. Créalas para esa línea en el módulo de Plantillas o elige otra línea.`
                : "No tienes plantillas aprobadas. Sincronízalas desde el módulo de Plantillas."}
            </p>
          ) : (
            <select
              id="templateId"
              name="templateId"
              required
              key={wabaElegida ?? "todas"}
              defaultValue={initialValues?.templateId ?? undefined}
              onChange={(e) => setEleccion({ waba: wabaElegida, id: e.target.value })}
              className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
            >
              {plantillasDeLinea.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.meta_template_name}
                </option>
              ))}
            </select>
          )}
          <VistaPreviaPlantilla className="mt-2" plantilla={plantillaMostrada} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="flex items-start gap-1.5 rounded-lg border border-border bg-background p-3 text-xs text-muted">
            <Info size={13} className="mt-0.5 shrink-0" />
            Solo se enviará a contactos con la ventana de 24h abierta (los que te escribieron
            recientemente) — WhatsApp no permite mensaje libre fuera de esa ventana.
          </p>
          <textarea
            name="messageBody"
            rows={3}
            placeholder="Escribe el mensaje..."
            defaultValue={initialValues?.messageBody ?? ""}
            className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
          />
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Adjuntar archivo (opcional)
            </label>
            <select
              value={mediaKind}
              onChange={(e) => {
                setMediaKind(e.target.value as MediaKind);
                setMediaUrl("");
                setMediaFilename("");
              }}
              className="mb-2 w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
            >
              <option value="">Ninguno</option>
              <option value="image">Imagen</option>
              <option value="video">Video</option>
              <option value="audio">Audio</option>
              <option value="document">Documento</option>
            </select>
            {mediaKind && (
              <input
                type="file"
                accept={mediaAccept[mediaKind]}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file, mediaKind);
                }}
                className="text-xs text-foreground file:mr-2 file:rounded-md file:border-0 file:bg-primary file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-primary-hover"
              />
            )}
            {uploading && <p className="mt-1 text-xs text-muted">Subiendo archivo...</p>}
            {mediaUrl && !uploading && (
              <p className="mt-1 text-xs text-success">✓ {mediaFilename || "Archivo listo"}</p>
            )}
            {uploadError && <p className="mt-1 text-xs text-red-400">{uploadError}</p>}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <p className="text-sm font-medium text-foreground">Audiencia</p>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted">
            Incluir por etiqueta (vacío = todos los contactos)
          </label>
          {tags.length === 0 ? (
            <p className="text-xs text-muted">No tienes etiquetas creadas.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => {
                const active = includeTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(includeTagIds, setIncludeTagIds, t.id)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted hover:bg-surface-hover"
                    }`}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
          )}
          {includeTagIds.map((id) => (
            <input key={id} type="hidden" name="includeTagIds" value={id} />
          ))}
        </div>

        {usaEtapas && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Etapa del lead (sin elegir ninguna, la campaña no filtra por etapa)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ETAPAS.map((e) => {
                const active = etapas.includes(e);
                return (
                  <button
                    key={e}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(etapas, setEtapas, e)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted hover:bg-surface-hover"
                    }`}
                  >
                    {ESTILO_ETAPA[e].texto}
                  </button>
                );
              })}
            </div>
            {etapas.map((e) => (
              <input key={e} type="hidden" name="etapas" value={e} />
            ))}
          </div>
        )}

        {usaEtapas && asesores.length > 0 && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Asignados a</label>
            <select
              name="asignadoId"
              value={asignadoId}
              onChange={(e) => setAsignadoId(e.target.value)}
              className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
            >
              <option value="">Todos (sin filtrar por asesor)</option>
              {asesores.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
        )}

        {usaEtapas && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Fecha en que llegó a la etapa</label>
            <p className="mb-2 text-[11px] text-muted">
              {etapaDesde || etapaHasta
                ? `Solo quienes llegaron a ${ESTILO_ETAPA[esEtapa(etapaFechaDe) ? etapaFechaDe : "frio"].texto} en ${textoDelRango(etapaDesde || null, etapaHasta || null)}, como en Admin > Leads.`
                : "Igual que el filtro de fechas de Admin > Leads. Sin fechas, no filtra."}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <select
                aria-label="Etapa de la fecha"
                value={etapaFechaDe}
                onChange={(e) => setEtapaFechaDe(e.target.value)}
                className="w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
              >
                {ETAPAS.map((e) => (
                  <option key={e} value={e}>
                    {ESTILO_ETAPA[e].texto}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Llegó desde"
                value={etapaDesde}
                onChange={(e) => setEtapaDesde(e.target.value)}
                className="w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
              />
              <input
                type="date"
                aria-label="Llegó hasta"
                value={etapaHasta}
                onChange={(e) => setEtapaHasta(e.target.value)}
                className="w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            {(etapaDesde || etapaHasta) && (
              <button
                type="button"
                onClick={() => {
                  setEtapaDesde("");
                  setEtapaHasta("");
                }}
                className="mt-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted hover:text-foreground"
              >
                Quitar fechas
              </button>
            )}
            {(etapaDesde || etapaHasta) && (
              <>
                <input type="hidden" name="etapaFechaDe" value={etapaFechaDe} />
                <input type="hidden" name="etapaDesde" value={etapaDesde} />
                <input type="hidden" name="etapaHasta" value={etapaHasta} />
              </>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-muted">
            Excluir por etiqueta (gana sobre la inclusión si un contacto tiene ambas)
          </label>
          {tags.length === 0 ? (
            <p className="text-xs text-muted">No tienes etiquetas creadas.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => {
                const active = excludeTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(excludeTagIds, setExcludeTagIds, t.id)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      active
                        ? "border-red-400 bg-red-400/10 text-red-400"
                        : "border-border text-muted hover:bg-surface-hover"
                    }`}
                  >
                    {t.excludes_followups ? `${t.name} (sin seguimientos)` : t.name}
                  </button>
                );
              })}
            </div>
          )}
          {excludeTagIds.map((id) => (
            <input key={id} type="hidden" name="excludeTagIds" value={id} />
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted">
            Fecha de registro del contacto
          </label>
          <p className="mb-2 text-[11px] text-muted">
            Filtra por cuándo llegó el contacto al CRM. Sin fecha, la campaña llega a todos.
          </p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {([
              ["Hoy", 0, 0],
              ["Ayer", 1, 1],
              ["Últimos 7 días", 6, 0],
              ["Este mes", "month", 0],
            ] as const).map(([label, from, to]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  const toDate = new Date();
                  toDate.setDate(toDate.getDate() - to);
                  const fromDate =
                    from === "month"
                      ? new Date(toDate.getFullYear(), toDate.getMonth(), 1)
                      : new Date(new Date().setDate(new Date().getDate() - from));
                  const fmt = (d: Date) => d.toISOString().slice(0, 10);
                  setCreatedFrom(fmt(fromDate));
                  setCreatedTo(fmt(toDate));
                }}
                className="rounded-full border border-border px-2.5 py-1 text-xs text-muted hover:border-primary hover:text-primary"
              >
                {label}
              </button>
            ))}
            {(createdFrom || createdTo) && (
              <button
                type="button"
                onClick={() => {
                  setCreatedFrom("");
                  setCreatedTo("");
                }}
                className="rounded-full border border-border px-2.5 py-1 text-xs text-muted hover:text-foreground"
              >
                Limpiar
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="createdFrom" className="mb-1 block text-xs font-medium text-muted">
                Desde
              </label>
              <input
                id="createdFrom"
                name="createdFrom"
                type="date"
                value={createdFrom}
                onChange={(e) => setCreatedFrom(e.target.value)}
                className="w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="createdTo" className="mb-1 block text-xs font-medium text-muted">
                Hasta
              </label>
              <input
                id="createdTo"
                name="createdTo"
                type="date"
                value={createdTo}
                onChange={(e) => setCreatedTo(e.target.value)}
                className="w-full rounded-[9px] border border-border bg-background px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>


        <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <Users size={15} className="shrink-0 text-primary" />
          <span className="text-foreground">
            {countLoading
              ? "Calculando..."
              : audienceCount === null
                ? "—"
                : `Se enviará a ${audienceCount} contacto${audienceCount === 1 ? "" : "s"}`}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <p className="text-sm font-medium text-foreground">Envío</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSendMode("now")}
            className={`flex-1 rounded-md border px-3 py-2 text-xs font-medium ${
              sendMode === "now"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted hover:bg-surface-hover"
            }`}
          >
            Envío inmediato
          </button>
          <button
            type="button"
            onClick={() => setSendMode("schedule")}
            className={`flex-1 rounded-md border px-3 py-2 text-xs font-medium ${
              sendMode === "schedule"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted hover:bg-surface-hover"
            }`}
          >
            Programar envío
          </button>
        </div>
        <div className="rounded-md border border-border bg-surface px-3 py-2 text-xs">
          <p className="font-medium text-foreground">Costo estimado del envío</p>
          {sendType !== "template" ? (
            <p className="mt-0.5 text-muted">Los mensajes libres no tienen costo de plantilla.</p>
          ) : audienceCount === null || countLoading ? (
            <p className="mt-0.5 text-muted">Se calcula al tener la cantidad de contactos.</p>
          ) : !esCategoriaConocida(plantillaMostrada?.category) ? (
            <p className="mt-0.5 text-muted">No se conoce la categoría de esta plantilla; sincronízala para estimar el costo.</p>
          ) : (
            <>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                ≈ ${(costoEstimadoCop(plantillaMostrada.category, audienceCount) ?? 0).toLocaleString("es-CO")} COP
              </p>
              <p className="text-muted">
                {audienceCount} contacto{audienceCount === 1 ? "" : "s"} × ${TARIFA_PLANTILLA_COP[plantillaMostrada.category]} COP (plantilla de{" "}
                {NOMBRE_CATEGORIA[plantillaMostrada.category]}). Es un promedio de la tarifa de Meta para Colombia; el cobro real lo hace Meta en tu cuenta de facturación y puede variar.
              </p>
            </>
          )}
          {sendType === "template" && (
            <div className="mt-2 border-t border-border pt-2">
              <p className="font-medium text-foreground">Límite de envíos en Meta</p>
              {limiteLinea === null || countLoading || audienceCount === null ? (
                <p className="mt-0.5 text-muted">Consultando el límite de tu línea...</p>
              ) : evaluacion?.estado === "desconocido" ? (
                <p className="mt-0.5 text-muted">No se pudo consultar el límite de esta línea en Meta.</p>
              ) : evaluacion?.estado === "sin_limite" ? (
                <p className="mt-0.5 text-muted">Tu línea no tiene límite diario de envíos en Meta.</p>
              ) : evaluacion && evaluacion.limite !== null ? (
                <>
                  <p className="mt-0.5 text-foreground">
                    Tu límite en Meta es de <b>{fmt(evaluacion.limite)}</b> contactos por día. Lo recomendado es máximo{" "}
                    <b>
                      {fmt(evaluacion.recomendadoMin!)} a {fmt(evaluacion.recomendadoMax!)}
                    </b>{" "}
                    por envío (40 % a 60 % del límite) para cuidar la calidad de tu línea.
                  </p>
                  {evaluacion.usadoHoy > 0 && (
                    <p className="text-muted">
                      En las últimas 24 h ya le escribiste a {fmt(evaluacion.usadoHoy)}; te quedan {fmt(evaluacion.disponibleHoy!)} hoy.
                    </p>
                  )}
                  {evaluacion.estado === "recomendado" ? (
                    <p className="mt-1 font-medium text-emerald-500">
                      ✓ {fmt(audienceCount)} contactos: dentro de lo recomendado.
                    </p>
                  ) : evaluacion.estado === "alto" ? (
                    <p className="mt-1 font-medium text-amber-500">
                      ⚠ {fmt(audienceCount)} contactos: está dentro de tu límite y se puede enviar, pero pasa lo recomendado. Si puedes,
                      divídela en dos campañas.
                    </p>
                  ) : (
                    <p className="mt-1 font-medium text-red-400">
                      ✕ {fmt(audienceCount)} contactos pasa tu límite de {fmt(evaluacion.limite)}. Meta no deja enviar por encima del
                      límite: divide la audiencia (por etiqueta, etapa o fecha) en campañas de máximo{" "}
                      {fmt(evaluacion.recomendadoMax!)} y envíalas en días distintos.
                    </p>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>
        {sendMode === "now" ? (
          <p className="text-xs text-muted">
            La campaña queda en borrador — la envías cuando quieras con el botón &quot;Enviar&quot;.
          </p>
        ) : (
          <div>
            <label htmlFor="scheduledAt" className="mb-1 block text-xs font-medium text-muted">
              Fecha y hora de envío
            </label>
            <input
              id="scheduledAt"
              name="scheduledAt"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              min={toLocalInputValue(new Date().toISOString())}
              required={sendMode === "schedule"}
              className="w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary"
            />
            <p className="mt-1 text-xs text-muted">
              Se enviará sola a esa hora, sin que tengas que volver a entrar.
            </p>
          </div>
        )}
      </div>

      {state && "error" in state && <p className="text-sm text-red-400">{state.error}</p>}

      <button
        type="submit"
        disabled={pending || uploading || excedeLimite || (sendType === "template" && plantillasDeLinea.length === 0)}
        className="mt-2 rounded-[10px] bg-primary px-4 py-[10px] text-[12.5px] font-bold text-white hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "Guardando..." : mode === "edit" ? "Guardar cambios" : "Crear campaña"}
      </button>
    </form>
  );
}
