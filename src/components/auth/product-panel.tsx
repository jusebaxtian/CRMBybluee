import { Inbox, Users, Megaphone, Zap, BarChart3, Bot, Check, CheckCheck, Sparkles } from "lucide-react";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";

/**
 * Panel derecho de las pantallas de autenticacion: una vista del propio CRM
 * (dashboard real: conexion, KPIs, contactos por dia, pendientes) con los
 * colores de la marca de diciembre 2026, y tarjetas flotantes de lo que hace
 * la herramienta: el agente de IA respondiendo un chat, la bandeja y una
 * campaña. Es una ilustracion estatica (aria-hidden), pero todo lo que
 * muestra existe en el producto.
 */

const MODULOS = [
  { icono: Inbox, nombre: "Bandeja", activo: true, insignia: "3" },
  { icono: Bot, nombre: "Agente IA" },
  { icono: Users, nombre: "Contactos" },
  { icono: Megaphone, nombre: "Campañas" },
  { icono: Zap, nombre: "Automatizaciones" },
  { icono: BarChart3, nombre: "Reportes" },
];

const KPIS = [
  { nombre: "Sin responder", valor: "3", delta: "-40 %" },
  { nombre: "Respondidos por IA", valor: "86", delta: "+24 %" },
  { nombre: "Contactos nuevos", valor: "128", delta: "+18 %" },
];

const BARRAS = [34, 52, 41, 68, 59, 83, 74];
const DIAS = ["L", "M", "X", "J", "V", "S", "D"];

const PENDIENTES = [
  { nombre: "Laura Gómez", texto: "¿Tienen envío a Medellín?", ia: true },
  { nombre: "Carlos Ruiz", texto: "Quiero el plan PRO", ia: false },
  { nombre: "Ana Torres", texto: "Gracias, ya pagué 🙌", ia: true },
];

export function ProductPanel() {
  const maximo = Math.max(...BARRAS);

  return (
    <div
      aria-hidden
      className="relative flex h-full min-h-[640px] flex-col items-center justify-center overflow-hidden rounded-[28px] border border-[#22C55E]/20 px-10 py-12"
      style={{
        background:
          "radial-gradient(70% 50% at 50% 30%, rgba(34,197,94,0.28) 0%, rgba(34,197,94,0) 70%), radial-gradient(60% 50% at 100% 0%, rgba(163,230,53,0.14) 0%, rgba(163,230,53,0) 60%), linear-gradient(160deg, #0B6B4F 0%, #064E3B 55%, #05281D 100%)",
      }}
    >
      {/* Lineas finas del manual */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full border border-white/[0.07]" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full border border-[#A3E635]/[0.12]" />
      <div className="pointer-events-none absolute bottom-[22%] left-[10%] h-2 w-2 rounded-full bg-white/30" />

      {/* Sello: la mascota y WhatsApp */}
      <div className="absolute right-8 top-8 flex items-center gap-2 rounded-full border border-white/15 bg-[#04140F]/70 py-1.5 pl-1.5 pr-3.5 backdrop-blur">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-cara-192.png" alt="" className="h-8 w-8 rounded-full" />
        <span className="text-[11px] font-semibold text-white">API oficial</span>
        <WhatsAppIcon size={15} className="text-[#22C55E]" />
      </div>

      {/* Dashboard */}
      <div className="relative mt-6 w-full max-w-[560px]">
        <div className="overflow-hidden rounded-[16px] border border-white/10 bg-background shadow-[0_40px_80px_rgba(0,0,0,0.45)]">
          {/* Barra superior */}
          <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/logo-cara-192.png" alt="" className="h-5 w-5 rounded-md" />
            <span className="text-[11px] font-semibold text-foreground">
              Bybluee <span className="text-[#22C55E]">CRM</span>
            </span>
            <div className="ml-4 h-5 flex-1 rounded-md bg-background" />
            <div className="h-5 w-5 rounded-full bg-[#22C55E]/20" />
          </div>

          <div className="flex">
            {/* Menu lateral */}
            <div className="w-[128px] shrink-0 border-r border-border bg-surface p-2.5">
              {MODULOS.map((m) => (
                <div
                  key={m.nombre}
                  className={`mb-1 flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-[10px] font-medium ${
                    m.activo ? "bg-[#22C55E]/15 text-[#4ADE80]" : "text-muted"
                  }`}
                >
                  <m.icono size={11} />
                  <span className="truncate">{m.nombre}</span>
                  {m.insignia && <span className="ml-auto rounded-full bg-[#22C55E] px-1.5 text-[8px] font-bold text-[#04140F]">{m.insignia}</span>}
                </div>
              ))}
            </div>

            {/* Contenido */}
            <div className="flex-1 space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-foreground">Buenos días, Sebastián</p>
                <span className="flex items-center gap-1 rounded-full bg-[#22C55E]/15 px-2 py-0.5 text-[9px] font-semibold text-[#4ADE80]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                  API conectada
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {KPIS.map((k) => (
                  <div key={k.nombre} className="rounded-[9px] border border-border bg-surface p-2">
                    <p className="truncate text-[8.5px] text-muted">{k.nombre}</p>
                    <p className="mt-0.5 font-dash-display text-[15px] font-bold text-foreground">{k.valor}</p>
                    <p className="text-[8.5px] font-semibold text-[#4ADE80]">{k.delta}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                <div className="rounded-[9px] border border-border bg-surface p-2.5">
                  <p className="text-[9px] font-semibold text-foreground">Contactos creados por día</p>
                  <div className="mt-2 flex h-[54px] items-end gap-1.5">
                    {BARRAS.map((v, i) => (
                      <div key={i} className="flex flex-1 flex-col items-center gap-1">
                        <div
                          className={`w-full rounded-[3px] ${i === BARRAS.length - 1 ? "bg-[#A3E635]" : "bg-[#22C55E]/35"}`}
                          style={{ height: `${(v / maximo) * 44}px` }}
                        />
                        <span className="text-[7.5px] text-muted">{DIAS[i]}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-[9px] border border-border bg-surface p-2.5">
                  <p className="text-[9px] font-semibold text-foreground">Últimos chats</p>
                  <ul className="mt-1.5 space-y-1.5">
                    {PENDIENTES.map((p) => (
                      <li key={p.nombre} className="flex items-center gap-1.5">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#22C55E]/15 text-[7.5px] font-bold text-[#4ADE80]">
                          {p.nombre.charAt(0)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[8.5px] font-medium text-foreground">{p.nombre}</p>
                          <p className="truncate text-[7.5px] text-muted">{p.texto}</p>
                        </div>
                        {p.ia && <span className="rounded-full bg-[#A3E635]/20 px-1 text-[7px] font-bold text-[#A3E635]">IA</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tarjeta flotante: el agente de IA respondiendo */}
        <div className="marca-burbuja absolute -bottom-20 -left-10 w-[236px] rounded-[14px] border border-[#22C55E]/30 bg-[#0A231B] p-3 shadow-[0_24px_50px_rgba(0,0,0,0.5)]">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/logo-cara-192.png" alt="" className="h-7 w-7 rounded-full" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold text-foreground">Agente de IA</p>
              <p className="flex items-center gap-1 text-[9px] text-[#4ADE80]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" /> Atendiendo · 24/7
              </p>
            </div>
            <WhatsAppIcon size={14} className="text-[#22C55E]" />
          </div>
          <div className="mt-2.5 space-y-1.5">
            <div className="w-fit max-w-[85%] rounded-[9px] rounded-tl-[3px] bg-[#123329] px-2 py-1.5 text-[9.5px] text-foreground">
              ¿Tienen envío a Medellín?
            </div>
            <div className="ml-auto w-fit max-w-[88%] rounded-[9px] rounded-tr-[3px] border border-dashed border-[#22C55E]/60 bg-[#0B2A1E] px-2 py-1.5 text-[9.5px] text-[#D1FAE5]">
              ¡Sí! Llega en 24 h 🚚 ¿Te comparto el catálogo?
              <span className="mt-0.5 flex items-center justify-end gap-1 text-[8px] text-[#A3E635]">
                <Sparkles size={8} /> IA · 3:12 a. m. <CheckCheck size={9} />
              </span>
            </div>
          </div>
        </div>

        {/* Tarjeta flotante: campaña */}
        <div className="marca-burbuja absolute -right-6 -top-10 w-[184px] rounded-[14px] border border-border bg-surface p-3 shadow-[0_24px_50px_rgba(0,0,0,0.45)]" style={{ animationDelay: "1.2s" }}>
          <div className="flex items-center gap-1.5 text-[9px] font-semibold text-muted">
            <Megaphone size={11} className="text-[#22C55E]" />
            Campaña · Lanzamiento
          </div>
          <p className="mt-1.5 font-dash-display text-[18px] font-bold text-foreground">1.240</p>
          <p className="text-[9px] text-muted">mensajes entregados</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
            <div className="h-full w-[86%] rounded-full bg-[#22C55E]" />
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[9px] font-semibold text-[#4ADE80]">
            <Check size={10} /> 86 % leídos
          </p>
        </div>

        {/* Tarjeta flotante: paso a una persona */}
        <div className="marca-burbuja absolute -bottom-6 right-6 flex items-center gap-2 rounded-full bg-[#A3E635] px-3 py-1.5 text-[10px] font-bold text-[#04140F] shadow-[0_14px_30px_rgba(163,230,53,0.3)]" style={{ animationDelay: ".6s" }}>
          <Check size={12} strokeWidth={3} /> Venta cerrada por Ana
        </div>
      </div>

      {/* Mensaje comercial */}
      <div className="relative mt-28 max-w-[460px] text-center">
        <p className="font-dash-display text-[28px] font-extrabold leading-[1.12] tracking-[-.02em] text-white">
          Tus agentes de IA atienden.<br /><span className="text-[#A3E635]">Tú cierras.</span>
        </p>
        <p className="mt-2.5 text-[14px] leading-relaxed text-[#D1FAE5]">
          Bandeja compartida, agente de IA, campañas, automatizaciones y seguimientos con la API oficial de Meta.
        </p>
      </div>
    </div>
  );
}
