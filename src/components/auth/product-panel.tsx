import { Check } from "lucide-react";

/**
 * Panel derecho de las pantallas de autenticacion (dic 2026): la mascota
 * Bybluee con la promesa de la marca, en la placa verde del manual. Es solo
 * decoracion (aria-hidden): quien la ve aun no ha entrado.
 */

const PUNTOS = ["API oficial de WhatsApp · Meta", "Todo tu equipo en un solo número", "Activo 24/7, también desde el celular"];

export function ProductPanel() {
  return (
    <div
      aria-hidden
      className="relative flex h-full min-h-[640px] flex-col items-center justify-center overflow-hidden rounded-[28px] border border-[#22C55E]/20 px-10 py-12"
      style={{
        background:
          "radial-gradient(70% 55% at 50% 38%, rgba(34,197,94,0.30) 0%, rgba(34,197,94,0) 70%), radial-gradient(60% 50% at 100% 0%, rgba(163,230,53,0.14) 0%, rgba(163,230,53,0) 60%), linear-gradient(160deg, #0B6B4F 0%, #064E3B 55%, #05281D 100%)",
      }}
    >
      {/* Ondas y lineas finas del manual */}
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full border border-white/[0.07]" />
      <div className="pointer-events-none absolute -left-12 -top-12 h-72 w-72 rounded-full border border-white/[0.05]" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full border border-[#A3E635]/[0.12]" />
      <div className="pointer-events-none absolute right-[16%] top-[12%] h-2.5 w-2.5 rounded-full bg-[#A3E635]/60" />
      <div className="pointer-events-none absolute bottom-[26%] left-[12%] h-2 w-2 rounded-full bg-white/30" />

      <div className="relative w-full max-w-[340px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/mascota-emblema.webp" alt="" className="marca-flotar w-full drop-shadow-[0_30px_50px_rgba(0,0,0,0.45)]" />
        <div className="marca-burbuja absolute -left-14 top-[16%] rounded-2xl rounded-bl-md border border-white/10 bg-[#04140F]/85 px-3.5 py-2.5 text-[13px] font-medium text-white shadow-[0_14px_30px_rgba(0,0,0,0.4)] backdrop-blur">
          👋 ¡Hola! ¿En qué te ayudo?
        </div>
        <div
          className="marca-burbuja absolute -right-12 top-[52%] flex items-center gap-2 rounded-2xl bg-[#22C55E] px-3.5 py-2.5 text-[13px] font-semibold text-[#04140F] shadow-[0_14px_30px_rgba(34,197,94,0.35)]"
          style={{ animationDelay: "1s" }}
        >
          <span className="grid size-6 place-items-center rounded-full bg-[#04140F] text-[#22C55E]">
            <Check size={13} strokeWidth={3} />
          </span>
          Venta cerrada
        </div>
      </div>

      <div className="relative mt-12 max-w-[440px] text-center">
        <p className="font-dash-display text-[30px] font-extrabold leading-[1.1] tracking-[-.02em] text-white">
          Tus agentes de IA atienden. <span className="text-[#A3E635]">Tú cierras.</span>
        </p>
        <p className="mt-3 text-[14px] leading-relaxed text-[#D1FAE5]">
          Bandeja compartida, campañas, automatizaciones y seguimientos en un solo lugar.
        </p>
        <ul className="mt-6 flex flex-wrap justify-center gap-2">
          {PUNTOS.map((p) => (
            <li key={p} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[12px] font-medium text-white">
              <span className="grid size-4 place-items-center rounded-full bg-[#A3E635] text-[#064E3B]">
                <Check size={10} strokeWidth={3} />
              </span>
              {p}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
