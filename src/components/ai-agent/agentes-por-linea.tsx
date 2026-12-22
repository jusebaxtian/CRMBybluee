"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bot, Plus } from "lucide-react";
import { AiAgentPanel } from "@/components/ai-agent/ai-agent-panel";
import type { CalendarioDelEspacio } from "@/components/ai-agent/agenda-del-agente";

type FollowupStep = { delay_minutes: number; focus: string };

export type AgenteFila = {
  whatsapp_account_id: string | null;
  provider: "openai" | "anthropic";
  model: string;
  agent_name: string;
  persona: string;
  is_active: boolean;
  followup_enabled?: boolean;
  followup_steps?: FollowupStep[];
  followup_template_id?: string | null;
  lee_imagenes?: boolean;
  retraso_segundos?: number;
  etiqueta_comprobante_id?: string | null;
  agenda_activa?: boolean;
  agenda_config?: unknown;
};

export type LineaOpcion = { id: string; label: string | null; display_phone_number: string };

type MediaItem = {
  id: string;
  key: string;
  label: string;
  trigger_description: string;
  media_type: "image" | "video" | "audio" | "document";
  media_url: string;
  /** Agente dueno del adjunto (0163): su linea, o null = el general. */
  whatsapp_account_id?: string | null;
};

type TemplateOption = { id: string; meta_template_name: string; language: string };

function etiqueta(l: LineaOpcion) {
  return l.label ? `${l.label} · ${l.display_phone_number}` : l.display_phone_number;
}

/**
 * Un agente de IA por linea (migracion 0118).
 *
 * Con una sola linea se ve igual que siempre. Con varias, arriba aparecen las
 * pestañas: "Otras líneas" (el agente que atiende las que no tengan uno
 * propio) y una por cada linea conectada.
 */
export function AgentesPorLinea({
  agentes,
  lineas,
  mediaItems = [],
  templates = [],
  etiquetas = [],
  calendario,
}: {
  calendario: CalendarioDelEspacio;
  agentes: AgenteFila[];
  lineas: LineaOpcion[];
  mediaItems?: MediaItem[];
  templates?: TemplateOption[];
  etiquetas?: { id: string; name: string }[];
}) {
  // La linea abierta va en la direccion (?linea=): al recargar se vuelve a la
  // misma, y no a otra cuyo agente tiene una configuracion distinta.
  const enUrl = useSearchParams().get("linea");
  const [seleccion, setSeleccion] = useState<string | null>(() => {
    if (enUrl === "otras") return null;
    if (enUrl && lineas.some((l) => l.id === enUrl)) return enUrl;
    // Empieza en el agente general si existe; si no, en el primero que haya.
    if (agentes.some((a) => !a.whatsapp_account_id)) return null;
    return agentes[0]?.whatsapp_account_id ?? null;
  });
  const abrirLinea = (id: string | null) => {
    setSeleccion(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "ai");
    url.searchParams.set("linea", id ?? "otras");
    window.history.replaceState(null, "", url);
  };

  const agenteDe = (lineaId: string | null) =>
    agentes.find((a) => (a.whatsapp_account_id ?? null) === lineaId) ?? null;

  const hayLlave = agentes.length > 0;
  // Cada agente ve y usa solo sus propios adjuntos (0163).
  const mediosDe = (lineaId: string | null) => mediaItems.filter((m) => (m.whatsapp_account_id ?? null) === lineaId);

  if (lineas.length < 2) {
    return (
      <AiAgentPanel
        agent={agenteDe(null)}
        mediaItems={mediosDe(null)}
        templates={templates}
        etiquetas={etiquetas}
        calendario={calendario}
        whatsappAccountId={null}
        hayLlaveEnElEspacio={hayLlave}
      />
    );
  }

  const pestanas: { id: string | null; nombre: string }[] = [
    { id: null, nombre: "Otras líneas" },
    ...lineas.map((l) => ({ id: l.id, nombre: etiqueta(l) })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[13px] border border-border bg-surface p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Bot size={16} className="text-primary" />
          Un agente por línea
        </div>
        <p className="mb-3 text-xs text-muted">
          Cada línea tiene su propio agente, independiente: nombre, prompt, adjuntos y seguimientos. Lo único que
          comparten es la API key. Si una línea no tiene agente propio, responde el de <strong>Otras líneas</strong>; si tampoco existe,
          la IA no responde en esa línea.
        </p>
        <div className="flex flex-wrap gap-2">
          {pestanas.map((p) => {
            const a = agenteDe(p.id);
            const activa = (seleccion ?? null) === p.id;
            return (
              <button
                key={p.id ?? "general"}
                type="button"
                onClick={() => abrirLinea(p.id)}
                className={`flex items-center gap-2 rounded-[10px] border px-3 py-2 text-[13px] transition-colors ${
                  activa ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border text-muted hover:text-foreground"
                }`}
              >
                {p.nombre}
                {a ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      a.is_active ? "bg-success/15 text-success" : "border border-border text-muted"
                    }`}
                  >
                    {a.is_active ? "Activo" : "Pausado"}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-muted">
                    <Plus size={10} /> Sin agente
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <AiAgentPanel
        // Al cambiar de línea se vuelve a montar el formulario con sus datos.
        key={seleccion ?? "general"}
        agent={agenteDe(seleccion ?? null)}
        mediaItems={mediosDe(seleccion ?? null)}
        templates={templates}
        etiquetas={etiquetas}
        calendario={calendario}
        whatsappAccountId={seleccion ?? null}
        hayLlaveEnElEspacio={hayLlave}
      />
    </div>
  );
}
