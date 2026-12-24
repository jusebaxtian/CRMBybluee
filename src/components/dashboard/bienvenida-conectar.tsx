"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, PlayCircle, Plus, Smartphone } from "lucide-react";
import { LogoMascota } from "@/components/marketing/logo-mascota";
import { AvisosDeEntorno, ScriptsDeMeta, useConectarWhatsApp } from "@/components/whatsapp/connect-whatsapp-button";
import { COOKIE_EXPLORAR } from "@/lib/whatsapp/sin-conexion";

type Modo = "api" | "coexistencia";

const OPCIONES: { modo: Modo; icono: typeof Plus; titulo: string; texto: string; pie: string }[] = [
  {
    modo: "coexistencia",
    icono: Smartphone,
    titulo: "Uso el número que ya tengo",
    texto: "Tus clientes te siguen escribiendo al mismo número de siempre.",
    pie: "Trae tus chats de los últimos 30 días",
  },
  {
    modo: "api",
    icono: Plus,
    titulo: "Conecto un número nuevo",
    texto: "El número vive solo en el CRM. No se usa en la app del celular.",
    pie: "Para una línea dedicada",
  },
];

/** Primera pantalla de una cuenta sin WhatsApp conectado. Tapa el menu; "Explorar" la quita. */
export function BienvenidaConectar({
  workspaceId,
  nombre,
  coexistencia,
  tutorialId,
}: {
  workspaceId: string;
  nombre: string;
  coexistencia: boolean;
  tutorialId: string | null;
}) {
  const router = useRouter();
  const c = useConectarWhatsApp();
  const [elegido, setElegido] = useState<Modo | null>(null);
  const opciones = coexistencia ? OPCIONES : OPCIONES.filter((o) => o.modo === "api");
  const conectando = c.status === "connecting";

  function explorar() {
    document.cookie = `${COOKIE_EXPLORAR}=${workspaceId}; path=/; max-age=604800; samesite=lax`;
    router.replace("/dashboard");
    router.refresh();
  }

  const enlaceExplorar = "font-dash-ui text-[13.5px] text-dash-text-2 underline underline-offset-2 hover:text-dash-text";

  return (
    <section
      aria-label="Conectar WhatsApp"
      className="fixed inset-0 z-[45] flex flex-col overflow-y-auto bg-dash-bg p-[18px] font-dash-ui text-dash-text min-[641px]:p-[30px]"
    >
      <ScriptsDeMeta alListo={c.alListo} alFallar={c.alFallar} />
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2.5">
          <LogoMascota className="h-[38px] w-[38px]" imgClassName="rounded-[10px]" />
          <span className="font-dash-display text-[18px] font-bold">ByBluee</span>
        </span>
        <button type="button" onClick={explorar} className={`${enlaceExplorar} max-[640px]:hidden`}>
          Explorar el CRM sin conectar
        </button>
      </header>

      <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col pt-7 min-[641px]:justify-center min-[641px]:py-8">
        <h1 className="mx-auto w-full max-w-[640px] font-dash-display text-[30px] font-bold leading-[1.12] tracking-[-.8px] min-[641px]:text-center min-[641px]:text-[44px]">
          <span className="min-[641px]:hidden">¿Qué WhatsApp vas a conectar?</span>
          <span className="max-[640px]:hidden">{nombre ? `${nombre}, ¿qué WhatsApp vas a conectar?` : "¿Qué WhatsApp vas a conectar?"}</span>
        </h1>
        <p className="mt-3 text-[15px] text-dash-text-2 min-[641px]:text-center min-[641px]:text-[16px]">
          Elige una opción y Meta te guía para vincularlo.
        </p>

        <AvisosDeEntorno entorno={c.entorno} copiado={c.copiado} copiarEnlace={c.copiarEnlace} />

        <div className={`mt-6 grid gap-4 ${opciones.length > 1 ? "min-[641px]:grid-cols-2" : ""}`}>
          {opciones.map(({ modo, icono: Icono, titulo, texto, pie }, i) => (
            <button
              key={modo}
              type="button"
              disabled={!c.sdkReady || conectando || c.entorno === "embebido"}
              onClick={() => {
                setElegido(modo);
                c.launchSignup(modo);
              }}
              className={`rounded-[16px] p-[22px] text-left transition-colors duration-150 disabled:cursor-default disabled:opacity-60 ${
                i === 0
                  ? "border-2 border-dash-green bg-dash-green-13 enabled:hover:bg-dash-green-20"
                  : "border border-dash-border bg-dash-card enabled:hover:border-dash-green"
              }`}
            >
              <span className="flex items-center justify-between text-dash-green-text">
                <Icono size={26} aria-hidden />
                <ArrowRight size={18} aria-hidden />
              </span>
              <span className="mt-3.5 block text-[18px] font-bold">{conectando && elegido === modo ? "Conectando…" : titulo}</span>
              <span className="mt-1.5 block text-[14px] leading-[1.5] text-dash-text-2">{texto}</span>
              <span className="mt-2.5 block text-[13px] font-bold text-dash-green-text">{pie}</span>
            </button>
          ))}
        </div>

        {c.sdkFallo && !c.sdkReady && (
          <p role="alert" className="mt-4 text-[13.5px] text-dash-amber">
            No se pudo abrir la conexión con Meta. Desactiva el bloqueador de anuncios para esta página y recárgala.
          </p>
        )}
        {c.message && (
          <p role="status" className={`mt-4 text-[13.5px] ${c.status === "error" ? "text-dash-red" : "text-dash-green-text"}`}>
            {c.message}
          </p>
        )}

        {tutorialId && (
            <Link
              href={`/dashboard/tutoriales?ver=${tutorialId}`}
              className="mt-7 flex items-center gap-5 rounded-[16px] border border-dash-border bg-dash-card px-6 py-[18px] transition-colors hover:border-dash-green max-[640px]:hidden"
            >
              <PlayCircle size={40} aria-hidden className="shrink-0 text-dash-green-text" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">¿No sabes cuál elegir? Mira el video</span>
                <span className="block text-[13.5px] text-dash-text-2">Te mostramos la conexión completa, paso a paso</span>
              </span>
              <span className="text-[13.5px] font-bold text-dash-green-text">Ver video</span>
            </Link>
        )}
        <div className="mt-auto flex flex-col items-center gap-5 pb-4 pt-8 min-[641px]:hidden">
          {tutorialId && (
            <Link href={`/dashboard/tutoriales?ver=${tutorialId}`} className="flex items-center gap-2 text-[14px] font-bold text-dash-green-text">
              <PlayCircle size={18} aria-hidden /> No sé cuál elegir: ver el video
            </Link>
          )}
          <button type="button" onClick={explorar} className={enlaceExplorar}>
            Explorar el CRM sin conectar
          </button>
        </div>
      </div>
    </section>
  );
}
