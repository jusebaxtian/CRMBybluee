"use client";

import { useState } from "react";
import { CalendarCheck, Plus, Trash2 } from "lucide-react";
import { DIAS, RECORDATORIO_MAXIMO, RECORDATORIO_MINIMO, leerConfig, type ConfigDeAgenda, type Franja } from "@/lib/agenda/citas-ia";

/** Estado del Google Calendar del dueno del espacio: ahi caen las citas que agenda la IA. */
export type CalendarioDelEspacio = { moduloIncluido: boolean; conectado: boolean; cuenta: string | null };

const campo =
  "w-full rounded-[9px] border border-border bg-background px-3 py-2 text-[13px] text-foreground outline-none focus:border-primary";
const etiqueta = "mb-1 block text-xs font-medium text-muted";
const ORDEN_DE_DIAS = [1, 2, 3, 4, 5, 6, 0];

const ANTICIPACION = [
  [0, "Sin mínimo"],
  [60, "1 hora antes"],
  [120, "2 horas antes"],
  [240, "4 horas antes"],
  [720, "12 horas antes"],
  [1440, "1 día antes"],
  [2880, "2 días antes"],
] as const;
const DIAS_ADELANTE = [7, 14, 21, 30, 60];
const DESCANSO = [0, 5, 10, 15, 20, 30, 45, 60];

/** Agrega el valor guardado si no es uno de los de la lista, para no cambiarlo sin querer. */
const conActual = (lista: readonly number[], actual: number) => (lista.includes(actual) ? [...lista] : [...lista, actual].sort((a, b) => a - b));

const UNIDADES = [
  { minutos: 1, texto: "minutos" },
  { minutos: 60, texto: "horas" },
  { minutos: 1440, texto: "días" },
];
const unidadDe = (minutos: number) => [...UNIDADES].reverse().find((u) => minutos % u.minutos === 0)!.minutos;

/** Cuanto antes de la cita se le recuerda al cliente (0208). 0 = apagado. */
function Recordatorio({ minutos, onCambio }: { minutos: number; onCambio: (m: number) => void }) {
  const [unidad, setUnidad] = useState(() => unidadDe(minutos || 60));
  const [cantidad, setCantidad] = useState(() => String((minutos || 60) / unidadDe(minutos || 60)));
  const enLimites = (m: number) => Math.min(RECORDATORIO_MAXIMO, Math.max(RECORDATORIO_MINIMO, Math.round(m) || 60));
  const aplicar = (c: string, u: number) => onCambio(enLimites(Number(c) * u));
  return (
    <div className="rounded-md border border-border p-3">
      <label className="flex items-center gap-2 text-[13px] font-medium text-foreground">
        <input
          type="checkbox"
          checked={minutos > 0}
          onChange={(e) => (e.target.checked ? aplicar(cantidad, unidad) : onCambio(0))}
          className="h-4 w-4 rounded border-border"
        />
        Recordarle la cita al cliente y pedirle que confirme
      </label>
      {minutos > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-foreground">
          <input
            aria-label="Cuánto tiempo antes"
            type="number"
            min={1}
            value={cantidad}
            onChange={(e) => {
              setCantidad(e.target.value);
              aplicar(e.target.value, unidad);
            }}
            onBlur={() => {
              // Lo que se ve es lo que se guarda: fuera de limites o vacio, se muestra el valor corregido.
              const m = enLimites(Number(cantidad) * unidad);
              const u = m % unidad === 0 ? unidad : unidadDe(m);
              setUnidad(u);
              setCantidad(String(m / u));
              onCambio(m);
            }}
            className={`${campo} !w-20`}
          />
          <select
            aria-label="Unidad de tiempo"
            value={unidad}
            onChange={(e) => {
              setUnidad(Number(e.target.value));
              aplicar(cantidad, Number(e.target.value));
            }}
            className={`${campo} !w-auto`}
          >
            {UNIDADES.map((u) => (
              <option key={u.minutos} value={u.minutos}>
                {u.texto}
              </option>
            ))}
          </select>
          antes de la cita
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted">
        Solo les llega a los clientes con una cita agendada por el agente, con botones para confirmar, cambiarla o cancelarla. Si la agendó
        muy cerca de la hora, no se le envía. Cuando el cliente lleva más de 24 horas sin escribir sale como plantilla, y Meta cobra ese
        mensaje. Desde {RECORDATORIO_MINIMO} minutos hasta {RECORDATORIO_MAXIMO / 1440} días antes.
      </p>
    </div>
  );
}

/**
 * Especialidad opcional del agente: agendar citas (0207). Va dentro del
 * formulario del agente y se guarda con el mismo boton.
 */
export function AgendaDelAgente({
  activaInicial,
  configInicial,
  calendario,
}: {
  activaInicial: boolean;
  configInicial: unknown;
  calendario: CalendarioDelEspacio;
}) {
  const [activa, setActiva] = useState(activaInicial);
  const [c, setC] = useState<ConfigDeAgenda>(() => leerConfig(configInicial));
  const cambiar = (parte: Partial<ConfigDeAgenda>) => setC((v) => ({ ...v, ...parte }));
  const franjasDe = (dia: number, franjas: Franja[]) => cambiar({ horario: { ...c.horario, [dia]: franjas } });

  return (
    <div className="rounded-lg border border-border p-4">
      {calendario.moduloIncluido && <input type="hidden" name="agendaConfig" value={JSON.stringify(c)} />}
      <label className="flex items-center gap-2 text-sm font-medium text-foreground">
        <input
          type="checkbox"
          name="agendaActiva"
          checked={activa && calendario.moduloIncluido}
          disabled={!calendario.moduloIncluido}
          onChange={(e) => setActiva(e.target.checked)}
          className="h-4 w-4 rounded border-border"
        />
        <CalendarCheck size={15} className="text-primary" />
        Agendar citas
      </label>
      <p className="mt-1 text-[11px] text-muted">
        El agente se especializa en llevar al cliente a una cita: revisa tu disponibilidad, le ofrece los horarios libres, la agenda en tu
        Google Calendar y se la confirma por WhatsApp. También la cambia o la cancela si el cliente lo pide. Si tu negocio no maneja citas,
        déjalo apagado.
      </p>

      {!calendario.moduloIncluido && (
        <p className="mt-2 text-[11px] text-warning">Tu plan no incluye Google Calendar, que es donde se agendan las citas. Mejora tu plan para usarlo.</p>
      )}

      {activa && calendario.moduloIncluido && (
        <div className="mt-4 flex flex-col gap-4">
          {calendario.conectado ? (
            <p className="rounded-md bg-success/10 px-3 py-2 text-xs text-success">
              Las citas caen en el Google Calendar del dueño de la cuenta{calendario.cuenta ? ` (${calendario.cuenta})` : ""}. Para bloquear una
              hora o un día, crea un evento en ese calendario y el agente no lo ofrecerá.
            </p>
          ) : (
            <p className="rounded-md bg-warning/15 px-3 py-2 text-xs text-warning">
              Primero el dueño de la cuenta debe conectar su Google Calendar en Configuración → Integraciones.
            </p>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-muted">¿Qué se puede agendar y cuánto dura?</span>
              <button
                type="button"
                onClick={() => cambiar({ servicios: [...c.servicios, { nombre: "", minutos: 30 }] })}
                className="text-xs font-medium text-primary hover:underline"
              >
                + Agregar servicio
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {c.servicios.map((s, i) => {
                const editar = (parte: Partial<typeof s>) =>
                  cambiar({ servicios: c.servicios.map((x, j) => (j === i ? { ...x, ...parte } : x)) });
                return (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      aria-label={`Nombre del servicio ${i + 1}`}
                      value={s.nombre}
                      maxLength={60}
                      onChange={(e) => editar({ nombre: e.target.value })}
                      placeholder="Ej: Valoración odontológica"
                      className={campo}
                    />
                    <input
                      aria-label={`Duración en minutos del servicio ${i + 1}`}
                      type="number"
                      min={10}
                      max={480}
                      step={5}
                      value={s.minutos || ""}
                      onChange={(e) => editar({ minutos: Number(e.target.value) })}
                      className={`${campo} !w-20 shrink-0`}
                    />
                    <span className="shrink-0 text-xs text-muted">min</span>
                    {c.servicios.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Quitar el servicio ${i + 1}`}
                        onClick={() => cambiar({ servicios: c.servicios.filter((_, j) => j !== i) })}
                        className="shrink-0 rounded-md p-1.5 text-muted hover:text-red-400"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <span className={etiqueta}>¿Qué días y a qué horas atiendes?</span>
            <div className="flex flex-col divide-y divide-border rounded-md border border-border">
              {ORDEN_DE_DIAS.map((dia) => {
                const franjas = c.horario[dia] ?? [];
                return (
                  <div key={dia} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-start">
                    <label className="flex w-28 shrink-0 items-center gap-2 pt-1 text-[13px] capitalize text-foreground">
                      <input
                        type="checkbox"
                        checked={franjas.length > 0}
                        onChange={(e) =>
                          franjasDe(dia, e.target.checked ? [{ desde: "08:00", hasta: "12:00" }, ...(dia === 6 || dia === 0 ? [] : [{ desde: "14:00", hasta: "18:00" }])] : [])
                        }
                        className="h-4 w-4 rounded border-border"
                      />
                      {DIAS[dia]}
                    </label>
                    {franjas.length === 0 ? (
                      <span className="pt-1 text-xs text-muted">Sin atención</span>
                    ) : (
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                        {franjas.map((f, i) => {
                          const editar = (parte: Partial<Franja>) => franjasDe(dia, franjas.map((x, j) => (j === i ? { ...x, ...parte } : x)));
                          return (
                            <div key={i} className="flex min-w-0 items-center gap-1.5 max-sm:w-full">
                              <input
                                aria-label={`${DIAS[dia]}, desde`}
                                type="time"
                                value={f.desde}
                                onChange={(e) => editar({ desde: e.target.value })}
                                className="rounded-md border border-border bg-background px-2 py-1 text-[13px] text-foreground outline-none focus:border-primary max-sm:min-w-0 max-sm:flex-1 max-sm:overflow-hidden max-sm:px-1 max-sm:[&::-webkit-calendar-picker-indicator]:hidden"
                              />
                              <span className="text-xs text-muted">a</span>
                              <input
                                aria-label={`${DIAS[dia]}, hasta`}
                                type="time"
                                value={f.hasta}
                                onChange={(e) => editar({ hasta: e.target.value })}
                                className="rounded-md border border-border bg-background px-2 py-1 text-[13px] text-foreground outline-none focus:border-primary max-sm:min-w-0 max-sm:flex-1 max-sm:overflow-hidden max-sm:px-1 max-sm:[&::-webkit-calendar-picker-indicator]:hidden"
                              />
                              {franjas.length > 1 && (
                                <button
                                  type="button"
                                  aria-label={`Quitar este horario del ${DIAS[dia]}`}
                                  onClick={() => franjasDe(dia, franjas.filter((_, j) => j !== i))}
                                  className="rounded-md p-1 text-muted hover:text-red-400"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {franjas.length < 3 && (
                          <button
                            type="button"
                            onClick={() => franjasDe(dia, [...franjas, { desde: "14:00", hasta: "18:00" }])}
                            className="flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            <Plus size={12} /> horario
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={c.atiendeFestivos}
                onChange={(e) => cambiar({ atiendeFestivos: e.target.checked })}
                className="h-4 w-4 rounded border-border"
              />
              También atiendo los festivos de Colombia
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className={etiqueta}>Se reserva mínimo</span>
              <select value={c.anticipacionMin} onChange={(e) => cambiar({ anticipacionMin: Number(e.target.value) })} className={campo}>
                {conActual(ANTICIPACION.map(([m]) => m), c.anticipacionMin).map((m) => (
                  <option key={m} value={m}>
                    {ANTICIPACION.find(([x]) => x === m)?.[1] ?? `${m} minutos antes`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={etiqueta}>Ofrecer los próximos</span>
              <select value={c.diasAdelante} onChange={(e) => cambiar({ diasAdelante: Number(e.target.value) })} className={campo}>
                {conActual(DIAS_ADELANTE, c.diasAdelante).map((d) => (
                  <option key={d} value={d}>
                    {d} días
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={etiqueta}>Descanso entre citas</span>
              <select value={c.margenMin} onChange={(e) => cambiar({ margenMin: Number(e.target.value) })} className={campo}>
                {conActual(DESCANSO, c.margenMin).map((m) => (
                  <option key={m} value={m}>
                    {m === 0 ? "Sin descanso" : `${m} minutos`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className={etiqueta}>¿Cómo es la cita?</span>
            <div className="flex flex-wrap gap-4 text-[13px] text-foreground">
              {[
                { meet: false, texto: "Presencial" },
                { meet: true, texto: "Virtual por Google Meet" },
              ].map((o) => (
                <label key={o.texto} className="flex items-center gap-2">
                  <input type="radio" checked={c.conMeet === o.meet} onChange={() => cambiar({ conMeet: o.meet })} className="h-4 w-4" />
                  {o.texto}
                </label>
              ))}
            </div>
            {!c.conMeet && (
              <input
                aria-label="Dirección e indicaciones"
                value={c.lugar}
                maxLength={300}
                onChange={(e) => cambiar({ lugar: e.target.value })}
                placeholder="Dirección e indicaciones. Ej: Calle 10 # 43-20, consultorio 305. Llega 10 minutos antes."
                className={`${campo} mt-2`}
              />
            )}
          </div>

          <div>
            <label>
              <span className={etiqueta}>¿Qué más debe preguntar antes de agendar? (opcional)</span>
              <input
                value={c.datos}
                maxLength={300}
                onChange={(e) => cambiar({ datos: e.target.value })}
                placeholder="Ej: cédula, motivo de la consulta y si es paciente nuevo"
                className={campo}
              />
            </label>
            <p className="mt-1 text-[11px] text-muted">El nombre siempre lo pide. Entre menos preguntes, más citas se agendan.</p>
            <label className="mt-2 flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={c.pedirCorreo}
                onChange={(e) => cambiar({ pedirCorreo: e.target.checked })}
                className="h-4 w-4 rounded border-border"
              />
              Pedir el correo para que Google le envíe la invitación
            </label>
          </div>

          <Recordatorio minutos={c.recordatorioMin} onCambio={(recordatorioMin) => cambiar({ recordatorioMin })} />
        </div>
      )}
    </div>
  );
}
