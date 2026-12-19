"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, Send } from "lucide-react";
import { estadoDePrueba, probarPlantilla } from "@/app/actions/probar-plantilla";
import { etiquetaDeOrigen, type VariableDePlantilla, type VariablePersonalizada } from "@/lib/contactos/variables";
import { botonConDato, datosDeEjemplo, type BotonDePlantilla } from "@/lib/whatsapp/prueba-plantilla";

const CADA_MS = 2500;
const CONSULTAS = 16;

type Resultado =
  | { tipo: "enviando" | "esperando" | "entregada" | "sin-confirmar"; numero: string }
  | { tipo: "error"; texto: string };

/** "Probar plantilla": escribe un numero y le llega tal como la veria un cliente. */
export function ProbarPlantilla({
  templateId,
  workspaceId,
  bodyText,
  variableCount,
  emparejamiento,
  buttons,
  propias,
  lineas,
}: {
  templateId: string;
  workspaceId: string;
  bodyText: string | null;
  variableCount: number;
  emparejamiento: VariableDePlantilla[] | null;
  buttons: BotonDePlantilla[] | null;
  propias: VariablePersonalizada[];
  /** Lineas por las que puede salir esta plantilla. */
  lineas: { id: string; nombre: string }[];
}) {
  const plantilla = { body_text: bodyText, variable_count: variableCount, variables_origen: emparejamiento, buttons };
  const [abierto, setAbierto] = useState(false);
  const [numero, setNumero] = useState("");
  const [lineaId, setLineaId] = useState(lineas[0]?.id ?? "");
  const [datos, setDatos] = useState<string[]>(() => datosDeEjemplo(plantilla));
  const [datoDelBoton, setDatoDelBoton] = useState("prueba");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const turno = useRef(0);
  const boton = botonConDato(buttons);
  const claveNumero = `probar-plantilla:${workspaceId}`;

  useEffect(
    () => () => {
      turno.current += 1;
    },
    []
  );

  function abrir() {
    try {
      setNumero((n) => n || localStorage.getItem(claveNumero) || "");
    } catch {
      // Sin almacenamiento: se escribe el numero y ya.
    }
    setAbierto(true);
  }

  function cerrar() {
    turno.current += 1;
    setResultado(null);
    setAbierto(false);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (resultado?.tipo === "enviando") return;
    const mio = ++turno.current;
    setResultado({ tipo: "enviando", numero });
    try {
      const r = await probarPlantilla({ templateId, numero, lineaId: lineaId || null, datos, datoDelBoton });
      if (turno.current !== mio) return;
      if ("error" in r) {
        setResultado({ tipo: "error", texto: r.error });
        return;
      }
      try {
        localStorage.setItem(claveNumero, numero);
      } catch {
        // No recordar el numero no impide nada.
      }
      setResultado({ tipo: "esperando", numero: r.numero });
      for (let i = 0; r.pruebaId && i < CONSULTAS; i += 1) {
        await new Promise((listo) => setTimeout(listo, CADA_MS));
        if (turno.current !== mio) return;
        // Un fallo al consultar no cambia que el mensaje ya salio.
        const estado = await estadoDePrueba(r.pruebaId).catch(() => null);
        if (turno.current !== mio) return;
        if (estado?.estado === "failed") {
          setResultado({ tipo: "error", texto: estado.detalle ?? "WhatsApp no pudo entregar la prueba." });
          return;
        }
        if (estado?.estado === "delivered" || estado?.estado === "read") {
          setResultado({ tipo: "entregada", numero: r.numero });
          return;
        }
      }
      setResultado({ tipo: "sin-confirmar", numero: r.numero });
    } catch {
      if (turno.current === mio) {
        setResultado({ tipo: "error", texto: "Se perdió la conexión. Revisa si la prueba llegó antes de enviarla otra vez." });
      }
    }
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={abrir}
        className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
      >
        <Send size={13} /> Probar plantilla
      </button>
    );
  }

  const campo =
    "w-full rounded-[9px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary";
  const enviando = resultado?.tipo === "enviando";

  return (
    <form onSubmit={enviar} className="flex w-full flex-col gap-3 rounded-lg border border-border p-3">
      <p className="text-xs font-semibold text-foreground">Probar plantilla</p>

      <label className="flex flex-col gap-1 text-[11px] text-muted">
        ¿A qué número de WhatsApp la enviamos?
        <input
          type="tel"
          inputMode="tel"
          autoComplete="off"
          required
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          placeholder="300 123 4567"
          className={campo}
        />
        <span>Si no es de Colombia, escríbelo con el código del país.</span>
      </label>

      {lineas.length > 1 && (
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Enviar desde
          <select value={lineaId} onChange={(e) => setLineaId(e.target.value)} className={campo}>
            {lineas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nombre}
              </option>
            ))}
          </select>
        </label>
      )}

      {datos.map((dato, i) => {
        const origen = emparejamiento?.[i]?.origen ?? (i === 0 ? "nombre" : null);
        return (
          <label key={i} className="flex flex-col gap-1 text-[11px] text-muted">
            {`{{${i + 1}}} ${origen ? etiquetaDeOrigen(origen, propias).split(" · ").pop() : "Dato de ejemplo"}`}
            <input
              type="text"
              required
              maxLength={200}
              value={dato}
              onChange={(e) => setDatos((d) => d.map((v, j) => (j === i ? e.target.value : v)))}
              className={campo}
            />
          </label>
        );
      })}

      {boton >= 0 && (
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Dato del enlace del botón «{buttons?.[boton].text}»
          <input
            type="text"
            required
            maxLength={200}
            value={datoDelBoton}
            onChange={(e) => setDatoDelBoton(e.target.value)}
            className={campo}
          />
        </label>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={enviando}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
        >
          {enviando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          {enviando ? "Enviando…" : "Enviar prueba"}
        </button>
        <button type="button" onClick={cerrar} disabled={enviando} className="px-2 py-1.5 text-xs text-muted hover:text-foreground">
          Cerrar
        </button>
      </div>

      <div role="status" className="text-xs leading-relaxed empty:hidden">
        {resultado?.tipo === "esperando" && (
          <p className="flex items-start gap-1.5 text-muted">
            <Loader2 size={13} className="mt-0.5 shrink-0 animate-spin" />
            Enviada al {resultado.numero}. Esperando que WhatsApp confirme la entrega…
          </p>
        )}
        {resultado?.tipo === "entregada" && (
          <p className="flex items-start gap-1.5 text-success">
            <Check size={13} className="mt-0.5 shrink-0" /> Entregada al {resultado.numero}. Revisa tu WhatsApp.
          </p>
        )}
        {resultado?.tipo === "sin-confirmar" && (
          <p className="text-muted">
            Enviada al {resultado.numero}, pero WhatsApp aún no confirma la entrega. Puede que el celular esté apagado o sin
            internet.
          </p>
        )}
        {resultado?.tipo === "error" && (
          <p className="flex items-start gap-1.5 text-red-400">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {resultado.texto}
          </p>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        Es un mensaje real: Meta lo cobra como cualquier plantilla. No crea un contacto ni un chat.
      </p>
    </form>
  );
}
