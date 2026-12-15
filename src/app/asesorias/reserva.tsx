"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, CalendarCheck, Loader2, MessageCircle, Video } from "lucide-react";
import { horariosDeAsesoria, reservarAsesoria } from "@/app/actions/asesorias";
import {
  ASESORIAS,
  TIPOS,
  claveDeDia,
  diaLargo,
  horaDe,
  type Horario,
  type TipoDePersona,
} from "@/lib/asesorias/asesorias";

type Pais = { iso: string; nombre: string; indicativo: string };
type Cita = { inicio: string; correo: string; meetUrl: string | null };

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// 16px en los campos: con menos, el iPhone hace zoom solo al tocarlos.
const campo =
  "w-full rounded-xl border border-white/15 bg-[#0A231B] text-base text-white placeholder:text-white/40 outline-none focus:border-[#22C55E] focus:ring-2 focus:ring-[#22C55E]/30";
const boton =
  "flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#22C55E] text-base font-semibold text-[#04140F] transition active:scale-[0.99] disabled:opacity-60";

function Etiqueta({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-white/85">
      {children}
    </label>
  );
}

function Alerta({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-200">
      {children}
    </p>
  );
}

type Props = { inicial: Horario[]; errorInicial: string | null; paises: Pais[]; whatsapp: string | null };

export function Reserva({ inicial, errorInicial, paises, whatsapp }: Props) {
  const enlaceWhatsapp = (texto: string) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`;
  const [horarios, setHorarios] = useState(inicial);
  const [errorAgenda, setErrorAgenda] = useState(errorInicial);
  const [dia, setDia] = useState<string>(() => (inicial[0] ? claveDeDia(inicial[0].inicio) : ASESORIAS.dias[0]));
  const [elegido, setElegido] = useState<Horario | null>(null);
  const [f, setF] = useState({
    nombre: "",
    correo: "",
    pais: "CO",
    telefono: "",
    tipo: "" as TipoDePersona | "",
    motivo: "",
    sitio: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [cita, setCita] = useState<Cita | null>(null);
  const [enviando, enviar] = useTransition();

  // Cada paso empieza arriba.
  const paso = cita ? "listo" : elegido ? "datos" : "hora";
  const pasoAnterior = useRef(paso);
  useEffect(() => {
    if (pasoAnterior.current === paso) return;
    pasoAnterior.current = paso;
    window.scrollTo({ top: 0 });
  }, [paso]);

  const poner =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const valor = e.target.value;
      setF((v) => ({ ...v, [k]: valor }));
    };

  async function recargar() {
    const r = await horariosDeAsesoria();
    if ("error" in r) return setErrorAgenda(r.error);
    setErrorAgenda(null);
    setHorarios(r.horarios);
    if (r.horarios[0] && !r.horarios.some((h) => claveDeDia(h.inicio) === dia)) setDia(claveDeDia(r.horarios[0].inicio));
  }

  function agendar(e: React.FormEvent) {
    e.preventDefault();
    if (!elegido || enviando) return;
    if (!f.tipo) return setError("Cuéntanos si eres cliente nuevo o ya eres cliente.");
    setError(null);
    enviar(async () => {
      try {
        const r = await reservarAsesoria({ ...f, inicio: elegido.inicio });
        if (r.ok) return setCita(r);
        setError(r.error);
        if (r.ocupado) {
          setElegido(null);
          await recargar();
        }
      } catch {
        setError("Se perdió la conexión. Revisa tu correo antes de intentar de nuevo: puede que la cita ya haya quedado.");
      }
    });
  }

  if (cita) {
    return (
      <div className="pt-10 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/mascota-emblema.webp" alt="" className="mx-auto h-32 w-32 object-contain" />
        <h1 className="mt-4 text-[28px] font-bold leading-tight">¡Listo, nos vemos!</h1>
        <p className="mt-5 text-lg font-semibold text-[#A3E635]">{mayuscula(diaLargo(cita.inicio))}</p>
        <p className="text-3xl font-bold">{horaDe(cita.inicio)}</p>
        <p className="mt-1 text-sm text-white/60">Hora de Colombia</p>
        <p className="mt-6 text-[15px] leading-relaxed text-white/80">
          Te enviamos la invitación con el enlace a <strong className="break-words text-white">{cita.correo}</strong>. Si no la
          ves, mira en spam.
        </p>
        <div className="mt-7 space-y-3">
          {cita.meetUrl && (
            <a href={cita.meetUrl} target="_blank" rel="noopener noreferrer" className={boton}>
              <Video className="h-5 w-5" /> Enlace de la videollamada
            </a>
          )}
          {whatsapp && <a
            href={enlaceWhatsapp(
              `Hola, tengo una asesoría el ${diaLargo(cita.inicio)} a las ${horaDe(cita.inicio)} y necesito cambiarla.`
            )}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/20 text-[15px] font-medium text-white"
          >
            <MessageCircle className="h-5 w-5" /> Necesito cambiar la hora
          </a>}
        </div>
      </div>
    );
  }

  if (elegido) {
    return (
      <div className="pt-6">
        <button
          type="button"
          onClick={() => {
            setElegido(null);
            setError(null);
          }}
          className="flex w-full items-center gap-3 rounded-2xl bg-[#0A231B] p-4 text-left"
        >
          <ArrowLeft className="h-5 w-5 shrink-0 text-[#A3E635]" />
          <span>
            <span className="block text-sm text-white/70">{mayuscula(diaLargo(elegido.inicio))}</span>
            <span className="block text-lg font-semibold">{horaDe(elegido.inicio)}</span>
          </span>
          <span className="ml-auto text-sm font-medium text-[#A3E635]">Cambiar</span>
        </button>

        <h1 className="mt-7 text-2xl font-bold">Cuéntame de ti</h1>

        <form onSubmit={agendar} className="mt-5 space-y-5">
          <div>
            <Etiqueta htmlFor="nombre">Tu nombre</Etiqueta>
            <input
              id="nombre"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              value={f.nombre}
              onChange={poner("nombre")}
              className={`${campo} h-12 px-4`}
            />
          </div>
          <div>
            <Etiqueta htmlFor="correo">Correo, para enviarte la invitación</Etiqueta>
            <input
              id="correo"
              type="email"
              required
              maxLength={200}
              autoComplete="email"
              value={f.correo}
              onChange={poner("correo")}
              className={`${campo} h-12 px-4`}
            />
          </div>
          <div>
            <Etiqueta htmlFor="telefono">WhatsApp</Etiqueta>
            <div className="grid grid-cols-[156px_minmax(0,1fr)] gap-2">
              <select aria-label="País" value={f.pais} onChange={poner("pais")} className={`${campo} h-12 pl-3 pr-1`}>
                {paises.map((p) => (
                  <option key={p.iso} value={p.iso}>
                    {p.indicativo} {p.nombre}
                  </option>
                ))}
              </select>
              <input
                id="telefono"
                type="tel"
                required
                autoComplete="tel-national"
                value={f.telefono}
                onChange={poner("telefono")}
                className={`${campo} h-12 px-4`}
              />
            </div>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-white/85">¿Ya trabajas con Bybluee?</legend>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(TIPOS) as TipoDePersona[]).map((t) => (
                <label
                  key={t}
                  className={`relative flex min-h-14 cursor-pointer items-center justify-center rounded-xl border px-2 text-center text-[15px] font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white ${
                    f.tipo === t ? "border-[#A3E635] bg-[#A3E635] text-[#04140F]" : "border-white/15 bg-[#0A231B] text-white"
                  }`}
                >
                  <input type="radio" name="tipo" value={t} checked={f.tipo === t} onChange={poner("tipo")} className="sr-only" />
                  {TIPOS[t]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Etiqueta htmlFor="motivo">¿Cuál es el motivo de la reunión?</Etiqueta>
            <textarea
              id="motivo"
              required
              minLength={5}
              maxLength={500}
              rows={4}
              value={f.motivo}
              onChange={poner("motivo")}
              placeholder="Ej.: me escriben muchos clientes y no alcanzo a responderles"
              className={`${campo} px-4 py-3 leading-relaxed`}
            />
          </div>
          <div aria-hidden="true" className="hidden">
            <input tabIndex={-1} autoComplete="off" name="sitio" value={f.sitio} onChange={poner("sitio")} />
          </div>

          {error && <Alerta>{error}</Alerta>}
          <button type="submit" disabled={enviando} className={boton}>
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <CalendarCheck className="h-5 w-5" />}
            {enviando ? "Agendando…" : "Agendar mi cita"}
          </button>
          <p className="text-center text-xs leading-relaxed text-white/55">
            Usamos tus datos solo para esta reunión.{" "}
            <a href="/privacidad" target="_blank" className="underline">
              Privacidad
            </a>
          </p>
        </form>
      </div>
    );
  }

  const delDia = horarios.filter((h) => claveDeDia(h.inicio) === dia);
  return (
    <div className="pt-7">
      <div className="flex items-center gap-3">
        <h1 className="text-[30px] font-bold leading-[1.12] tracking-tight">
          Hablemos <span className="text-[#A3E635]">30 minutos</span> de tu negocio
        </h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/mascota-emblema.webp" alt="" className="h-24 w-24 shrink-0 object-contain" />
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-white/80">
        Cuéntame qué te está frenando y lo miramos juntos: dudas, soporte o ideas para vender más. Te atiendo yo, Juanes, por
        videollamada y sin costo.
      </p>

      {error && (
        <div className="mt-5">
          <Alerta>{error}</Alerta>
        </div>
      )}

      {errorAgenda ? (
        <div className="mt-7 rounded-2xl bg-[#0A231B] p-5 text-[15px]">
          <p>{errorAgenda}</p>
          <button type="button" disabled={enviando} onClick={() => enviar(recargar)} className={`${boton} mt-4`}>
            Intentar de nuevo
          </button>
        </div>
      ) : horarios.length === 0 ? (
        <div className="mt-7 rounded-2xl bg-[#0A231B] p-5 text-[15px] leading-relaxed">
          <p>Ya no quedan espacios. Escríbeme y buscamos otro momento.</p>
          {whatsapp && <a href={enlaceWhatsapp("Hola, quería una asesoría y ya no hay espacios.")} className={`${boton} mt-4`}>
            <MessageCircle className="h-5 w-5" /> Escribir por WhatsApp
          </a>}
        </div>
      ) : (
        <>
          <h2 className="mt-8 text-lg font-semibold">Elige el día</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {ASESORIAS.dias.map((d) => {
              const libres = horarios.filter((h) => claveDeDia(h.inicio) === d).length;
              const activo = d === dia;
              const nombreDia = new Date(`${d}T12:00:00-05:00`).toLocaleDateString("es-CO", {
                timeZone: "America/Bogota",
                weekday: "long",
              });
              return (
                <button
                  key={d}
                  type="button"
                  disabled={libres === 0}
                  aria-pressed={activo}
                  onClick={() => setDia(d)}
                  className={`rounded-2xl border py-3 text-center transition disabled:opacity-40 ${
                    activo ? "border-[#A3E635] bg-[#A3E635] text-[#04140F]" : "border-white/15 bg-[#0A231B]"
                  }`}
                >
                  <span className="block text-sm font-medium">{mayuscula(nombreDia)}</span>
                  <span className="block text-[28px] font-bold leading-tight">{Number(d.slice(8))}</span>
                  <span className={`block text-xs ${activo ? "text-[#04140F]/75" : "text-white/60"}`}>
                    {libres === 0 ? "Sin espacio" : libres === 1 ? "1 espacio" : `${libres} espacios`}
                  </span>
                </button>
              );
            })}
          </div>

          <h2 className="mt-7 text-lg font-semibold">Elige la hora</h2>
          <p className="text-sm text-white/60">Hora de Colombia</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {delDia.map((h) => (
              <button
                key={h.inicio}
                type="button"
                onClick={() => {
                  setError(null);
                  setElegido(h);
                }}
                className="h-14 rounded-xl border border-[#22C55E]/50 bg-[#0A231B] text-base font-semibold transition hover:border-[#22C55E] active:bg-[#22C55E] active:text-[#04140F]"
              >
                {horaDe(h.inicio)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
