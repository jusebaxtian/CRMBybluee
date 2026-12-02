import Link from "next/link";
import { Check, ArrowRight, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Reveal } from "@/components/marketing/reveal";
import { BentoFunciones } from "@/components/marketing/bento-funciones";
import { SocialLinks } from "@/components/marketing/social-links";
import { InsigniaPartner } from "@/components/marketing/insignia-partner";
import { ApiConexiones } from "@/components/marketing/api-conexiones";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { AgenteEscribiendo, BandejaViva, Cinta, Contador, Flujo, Testimonios } from "@/components/marketing/viva";
import { getActivePlansWithFeatures, planCycleLabel, formatCents } from "@/lib/billing/plans";
import { CLASE_MARCA, ESTILO_MARCA } from "@/components/marketing/marca";
import { LogoMascota } from "@/components/marketing/logo-mascota";

/**
 * Pagina principal con la linea grafica de diciembre 2026 (manual de marca
 * Bybluee CRM): fondo menta, verdes de la marca, Poppins y la mascota Bybluee
 * como imagen principal. El logo es la cara de la mascota. Mismo contenido de
 * antes: problema -> que hace -> como funciona -> IA -> API -> resultados ->
 * planes -> preguntas -> cierre.
 */

const CLIENTES = ["tusrepuestos.com.co", "Crédito Brilla", "Lavaseco Unitex", "GRUPO EXPRO", "Tokio Mayoristas", "SERVIRPLUS", "Asesorías Académicas", "GC Solutions", "Wom Colombia", "YANLA SHOPS"];

const PAISES: [string, string][] = [
  ["🇨🇴", "Colombia"], ["🇲🇽", "México"], ["🇦🇷", "Argentina"], ["🇨🇱", "Chile"], ["🇵🇪", "Perú"], ["🇪🇨", "Ecuador"], ["🇻🇪", "Venezuela"],
  ["🇧🇴", "Bolivia"], ["🇵🇾", "Paraguay"], ["🇺🇾", "Uruguay"], ["🇬🇹", "Guatemala"], ["🇭🇳", "Honduras"], ["🇸🇻", "El Salvador"],
  ["🇳🇮", "Nicaragua"], ["🇨🇷", "Costa Rica"], ["🇵🇦", "Panamá"], ["🇩🇴", "Rep. Dominicana"], ["🇨🇺", "Cuba"], ["🇵🇷", "Puerto Rico"],
  ["🇪🇸", "España"], ["🇺🇸", "Hispanos en EE. UU."],
];

const FAQ: [string, string][] = [
  ["¿Bybluee usa la API oficial de WhatsApp?", "Sí. Conectas tu número con el registro oficial de Meta desde el mismo CRM. No usamos celulares conectados ni métodos que bloqueen tu línea."],
  ["¿Puedo tener varias personas respondiendo el mismo número?", "Sí. Añades a tu equipo, cada persona entra con su usuario (web o app móvil), recibe los chats que le asignas y tú ves todo. Ilimitado en PRO."],
  ["¿Tienen aplicación para el celular?", "Sí. La misma bandeja en tu celular, con notificaciones al instante y notas de voz, para responder desde donde estés."],
  ["¿Puedo pausar la IA o las automatizaciones?", "En cualquier chat, con un botón. También puedes limitar cada automatización a una línea o a una etiqueta."],
  ["¿Las plantillas las aprueba Meta?", "Sí, se envían a aprobación desde el CRM y normalmente responden en minutos. Con plantilla aprobada puedes escribirle a quien quieras, aun fuera de las 24 horas."],
  ["¿Qué pasa con mi historial si cambio de celular o de equipo?", "Nada: el historial vive en el CRM, no en un teléfono."],
];

// Botones de la marca: principal en verde oscuro, secundario blanco con borde.
const BTN = "inline-flex items-center gap-2 rounded-full bg-[#22C55E] px-6 py-3 text-sm font-bold text-[#04140F] shadow-[0_10px_30px_rgba(34,197,94,0.35)] transition hover:-translate-y-0.5 hover:bg-[#4ADE80] hover:shadow-[0_16px_40px_rgba(34,197,94,0.45)]";
const BTN_GHOST = "inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-foreground transition hover:-translate-y-0.5 hover:border-[#22C55E] hover:bg-white/10";
const BTN_LIMA = "inline-flex items-center gap-2 rounded-full bg-[#A3E635] px-6 py-3 text-sm font-bold text-[#064E3B] shadow-[0_10px_26px_rgba(163,230,53,0.35)] transition hover:-translate-y-0.5 hover:bg-[#B5EE55]";
const EYEBROW = "inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/15 px-3 py-1 text-xs font-semibold uppercase tracking-[.12em] text-[#4ADE80]";
const H2 = "mt-3 font-dash-display text-[clamp(28px,3.6vw,42px)] font-bold leading-[1.1] tracking-[-.02em] text-foreground text-balance";

/** Expresion de la mascota. El JPG trae fondo claro: multiply lo funde con el menta. */
function Mascota({ expresion, className = "" }: { expresion: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/marca/expresion-${expresion}.webp`} alt={`Bybluee ${expresion}`} className={`mix-blend-multiply ${className}`} />
  );
}

function Logo({ tam = 36 }: { tam?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMascota src="/marca/logo-cara-192.png" alt="Bybluee" style={{ width: tam, height: tam }} imgClassName="rounded-[11px] shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_6px_18px_rgba(34,197,94,0.25)]" />
      <span className="whitespace-nowrap font-dash-display text-lg font-bold tracking-[-.01em] text-foreground">
        Bybluee <span className="text-[#22C55E] max-[420px]:hidden">CRM</span>
      </span>
    </span>
  );
}

export default async function Home() {
  const supabase = await createClient();
  const plans = await getActivePlansWithFeatures(supabase);

  const { data: supportSetting } = await supabase
    .from("platform_settings")
    .select("value")
    .eq("key", "support_whatsapp_number")
    .maybeSingle();
  const salesWhatsappNumber = supportSetting?.value || "573000000000";
  const waHref = `https://wa.me/${salesWhatsappNumber}?text=${encodeURIComponent("Hola, quiero información sobre Bybluee CRM.")}`;
  const waApiHref = `https://wa.me/${salesWhatsappNumber}?text=${encodeURIComponent("Hola, quiero información sobre la API y los webhooks de Bybluee.")}`;

  return (
    <div
      className={`${CLASE_MARCA} min-h-screen overflow-x-hidden bg-background text-foreground/90`}
      style={ESTILO_MARCA}
    >
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#04140F]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-5">
          <Link href="/" aria-label="Bybluee CRM, inicio"><Logo /></Link>
          <nav className="hidden items-center gap-6 text-[13.5px] font-medium text-muted md:flex">
            <a href="#que" className="hover:text-foreground">Qué hace</a>
            <a href="#flujo" className="hover:text-foreground">Cómo funciona</a>
            <a href="#ia" className="hover:text-foreground">Agente IA</a>
            <a href="#api" className="hover:text-foreground">API</a>
            <a href="#planes" className="hover:text-foreground">Planes</a>
            <a href="#faq" className="hover:text-foreground">Preguntas</a>
          </nav>
          <div className="flex gap-2">
            {/* En el celular tambien se puede entrar (2 dic 2026): antes el boton se ocultaba. */}
            <Link href="/login" className="inline-flex items-center whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:border-[#22C55E] max-sm:px-3 max-sm:py-2 max-sm:text-[13px]">
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Iniciar sesión</span>
            </Link>
            <Link href="/signup" className={`${BTN} whitespace-nowrap px-4 py-2.5 max-sm:px-3 max-sm:py-2 max-sm:text-[13px]`}>Crear cuenta</Link>
          </div>
        </div>
      </header>

      {/* Hero: la mascota es la imagen principal */}
      <section className="relative overflow-hidden bg-[radial-gradient(1000px_600px_at_75%_10%,#0B3D2C,transparent_70%),linear-gradient(180deg,#05190F,#04140F)] pb-6 pt-14">
        <div className="pointer-events-none absolute right-[-10%] top-[-15%] h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,#22C55E33,transparent_65%)]" />
        <div className="pointer-events-none absolute bottom-[-20%] left-[-10%] h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,#A3E63533,transparent_65%)]" />
        <div className="relative mx-auto grid max-w-[1160px] items-center gap-10 px-5 md:grid-cols-[1.05fr_1fr]">
          <div>
            <Reveal><p className={EYEBROW}><span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" /> API oficial de WhatsApp Business · Meta</p></Reveal>
            <Reveal delay={80}>
              <h1 className="mb-4 mt-4 font-dash-display text-[clamp(38px,5.4vw,64px)] font-extrabold leading-[1.04] tracking-[-.03em] text-foreground text-balance">
                Tus agentes de IA atienden. <span className="relative inline-block text-[#22C55E]">Tú cierras.<span aria-hidden className="absolute -bottom-1 left-0 right-0 h-[6px] rounded-full bg-[#A3E635]/60" /></span>
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="max-w-[52ch] text-[17px] leading-[1.6] text-muted">
                Tu WhatsApp responde, insiste y vende. Un número oficial con todo tu equipo dentro, activo 24/7: respuestas automáticas en segundos, seguimientos al que se enfría y campañas que no bloquean tu línea. Desde el computador o desde la app móvil.
              </p>
            </Reveal>
            <Reveal delay={220}>
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <Link href="/signup" className={BTN}>Crear mi cuenta <ArrowRight size={16} /></Link>
                <a href="#flujo" className={BTN_GHOST}>Ver cómo funciona</a>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-muted">
                {["Conectas tu número en 5 minutos", "App móvil incluida", "Activo 24/7", "Soporte por WhatsApp"].map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <span className="grid size-4 place-items-center rounded-full bg-[#22C55E] text-white"><Check size={10} strokeWidth={3} /></span>
                    {t}
                  </span>
                ))}
              </div>
            </Reveal>
            <Reveal delay={280}>
              <div className="mt-7 flex flex-wrap gap-8">
                <div><Contador hasta={5000} prefijo="+" className="block font-dash-display text-[38px] font-bold leading-none tracking-[-.03em] text-foreground" /><span className="text-xs text-muted">negocios activos</span></div>
                <div><Contador hasta={100000} prefijo="+" className="block font-dash-display text-[38px] font-bold leading-none tracking-[-.03em] text-foreground" /><span className="text-xs text-muted">mensajes al día</span></div>
                <div><Contador hasta={2} sufijo=" seg" className="block font-dash-display text-[38px] font-bold leading-none tracking-[-.03em] text-foreground" /><span className="text-xs text-muted">y tu cliente ya está atendido</span></div>
              </div>
            </Reveal>
          </div>

          <Reveal delay={120}>
            <div className="relative mx-auto aspect-square w-full max-w-[460px]">
              <div className="absolute inset-[6%] rounded-full bg-[radial-gradient(circle,#22C55E55,transparent_70%)] blur-2xl" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/marca/mascota-emblema.webp" alt="Bybluee, la mascota de Bybluee CRM, con el pulgar arriba" className="marca-flotar relative h-full w-full drop-shadow-[0_30px_50px_rgba(6,78,59,0.35)]" />
              <div className="marca-burbuja absolute -left-1 top-[6%] rounded-2xl rounded-bl-md border border-white/10 bg-[#0F2E24] px-3 py-2 text-[12px] sm:top-[14%] sm:px-3.5 sm:py-2.5 sm:text-[13px] font-medium text-foreground shadow-[0_14px_30px_rgba(0,0,0,0.4)] sm:-left-8">
                👋 ¡Hola! ¿En qué te ayudo?
              </div>
              <div className="marca-burbuja absolute -right-1 top-[44%] flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0F2E24] px-3 py-2 text-[12px] max-sm:top-[24%] sm:px-3.5 sm:py-2.5 sm:text-[13px] font-semibold text-foreground shadow-[0_14px_30px_rgba(0,0,0,0.4)] sm:-right-6" style={{ animationDelay: "1.2s" }}>
                <span className="grid size-6 place-items-center rounded-full bg-[#A3E635] text-[12px]">⚡</span> Respondido en 2 seg
              </div>
              <div className="marca-burbuja absolute bottom-[-3%] right-[-1%] flex items-center gap-2 rounded-2xl bg-[#22C55E] px-3 py-2 text-[12px] sm:bottom-[8%] sm:left-[2%] sm:right-auto sm:px-3.5 sm:py-2.5 sm:text-[13px] font-semibold text-[#04140F] shadow-[0_14px_30px_rgba(34,197,94,0.35)]" style={{ animationDelay: ".6s" }}>
                <span className="grid size-6 place-items-center rounded-full bg-[#04140F] text-[#22C55E]"><Check size={13} strokeWidth={3} /></span> Venta cerrada
              </div>
            </div>
          </Reveal>
        </div>

        <div className="relative mx-auto mt-10 flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-5">
          <InsigniaPartner />
          <div className="flex items-center gap-3">
            <SocialLinks />
            <a href={waHref} target="_blank" rel="noopener noreferrer" aria-label="Escríbenos por WhatsApp" className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-muted transition hover:-translate-y-0.5 hover:border-primary hover:text-primary">
              <WhatsAppIcon size={15} />
            </a>
          </div>
        </div>
      </section>

      {/* Clientes */}
      <div className="border-y border-border bg-[#071C15] py-4">
        <Cinta velocidad={28} items={CLIENTES.map((c) => <span key={c} className="text-[13px] font-semibold text-muted"><span className="mr-2.5 text-[9px] text-[#22C55E] align-[2px]">◆</span>{c}</span>)} />
      </div>

      {/* Países: placa verde oscuro del manual */}
      <section className="bg-[linear-gradient(120deg,#064E3B,#0B6B4F_55%,#064E3B)] py-9 text-white">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center gap-4 px-5 text-center">
          <Reveal>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#A3E635]">Toda Latinoamérica</p>
            <h3 className="mt-2 font-dash-display text-[clamp(20px,2.6vw,28px)] font-bold tracking-[-.02em] text-balance">Conecta la API de WhatsApp en cualquier país de habla hispana</h3>
            <p className="mx-auto mt-2 max-w-[60ch] text-sm text-[#D1FAE5]">Un solo CRM, en español, para números de todos estos países. Conectas tu línea con el registro oficial de Meta desde el mismo panel.</p>
          </Reveal>
          <Cinta velocidad={40} className="w-full" items={PAISES.map(([b, n]) => <span key={n} className="text-[13px] font-medium"><em className="mr-2 text-[26px] not-italic leading-none align-middle">{b}</em>{n} <b className="text-[11px] font-black text-[#A3E635]">✓</b></span>)} />
        </div>
      </section>

      {/* Problema */}
      <section id="problema" className="mx-auto max-w-[1160px] px-5 py-20">
        <Reveal>
          <div className="mx-auto mb-10 max-w-[680px] text-center">
            <Mascota expresion="pensando" className="mx-auto mb-2 h-[110px] w-auto" />
            <p className={EYEBROW}>El problema real</p>
            <h2 className={H2}>Un WhatsApp sin sistema pierde ventas</h2>
            <p className="mt-3 leading-[1.6] text-muted">Con el WhatsApp normal los chats se pierden en el scroll, nadie sabe quién atendió qué y el cliente que no respondió se enfría para siempre. Con Bybluee llevas tu negocio en el celular, pero con orden, equipo y automatización.</p>
          </div>
        </Reveal>
        <Reveal>
          <div className="relative grid gap-4 md:grid-cols-2">
            <div className="rounded-[22px] border border-border bg-surface p-7 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
              <h3 className="mb-4 font-dash-display text-xl font-semibold text-foreground">WhatsApp normal</h3>
              <ul className="grid gap-3 text-sm text-muted">
                {["Todo el historial atrapado en un solo teléfono", "Clientes sin respuesta por horas", "Envíos masivos que terminan en bloqueo", "Nadie hace seguimiento al que no compró"].map((t) => (
                  <li key={t} className="flex items-start gap-2.5"><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-red-500/15 text-[11px] font-bold text-red-400">✕</span>{t}</li>
                ))}
              </ul>
            </div>
            <div className="absolute left-1/2 top-1/2 z-10 hidden h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#A3E635] text-lg font-black text-[#064E3B] shadow-[0_0_0_8px_var(--background)] md:grid">→</div>
            <div className="rounded-[22px] bg-[linear-gradient(160deg,#0B6B4F,#064E3B)] p-7 text-white shadow-[0_24px_60px_rgba(6,78,59,0.25)]">
              <h3 className="mb-4 font-dash-display text-xl font-semibold">Con Bybluee</h3>
              <ul className="grid gap-3 text-sm text-[#D1FAE5]">
                {["Tu negocio en el celular, con la app, y todo el equipo en el mismo número", "Responde en 2 segundos, 24/7, todos los días", "Campañas con plantillas aprobadas por Meta", "Seguimientos automáticos hasta que responde"].map((t) => (
                  <li key={t} className="flex items-start gap-2.5"><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#A3E635] text-[#064E3B]"><Check size={11} strokeWidth={3} /></span>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Bandeja: el producto funcionando */}
      <section className="mx-auto grid max-w-[1160px] items-center gap-10 px-5 pb-20 md:grid-cols-[.9fr_1.1fr]">
        <Reveal>
          <p className={EYEBROW}>Tu bandeja, viva</p>
          <h2 className={H2}>Todo tu equipo, un solo número</h2>
          <p className="mt-3 leading-[1.6] text-muted">La respuesta automática atiende en segundos, el chat cae en la persona correcta y nadie se queda sin respuesta. Así se ve Bybluee mientras trabaja.</p>
        </Reveal>
        <BandejaViva />
      </section>

      {/* Qué hace */}
      <section id="que" className="border-y border-border bg-[#071C15]">
        <div className="mx-auto max-w-[1160px] px-5 py-16">
          <Reveal>
            <div className="mx-auto mb-10 max-w-[640px] text-center">
              <p className={EYEBROW}>Qué hace por ti</p>
              <h2 className={H2}>Todo lo que necesitas para vender por WhatsApp</h2>
            </div>
          </Reveal>
          <BentoFunciones />
        </div>
      </section>

      {/* Flujo */}
      <section id="flujo" className="mx-auto max-w-[1160px] px-5 py-20">
        <Reveal>
          <div className="mx-auto mb-10 max-w-[640px] text-center">
            <Mascota expresion="atento" className="mx-auto mb-2 h-[100px] w-auto" />
            <p className={EYEBROW}>Cómo funciona</p>
            <h2 className={H2}>De “hola” a venta, sin que se te escape nadie</h2>
          </div>
        </Reveal>
        <Flujo />
      </section>

      {/* IA */}
      <section id="ia" className="border-y border-border bg-[#071C15] py-20">
        <div className="mx-auto grid max-w-[1160px] items-center gap-10 px-5 md:grid-cols-2">
          <Reveal>
            <div className="flex items-end gap-3">
              <Mascota expresion="tranquilo" className="h-[90px] w-auto" />
              <p className={`${EYEBROW} mb-3`}>Agente de IA</p>
            </div>
            <h2 className={H2}>Mientras tú duermes, tu agente responde.</h2>
            <p className="mt-3 leading-[1.6] text-muted">Le das instrucciones en español, tu catálogo y tu tono. Atiende, califica y, si el cliente pide hablar con alguien, te avisa y se hace a un lado.</p>
            <ul className="mt-5 grid gap-2.5 text-sm text-foreground/90">
              {["Trabaja 24/7 y se pausa en cualquier chat con un botón", "Nunca inventa precios: usa lo que tú le diste", "Seguimientos con IA cuando el cliente no responde"].map((t) => (
                <li key={t} className="flex items-start gap-2.5"><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#22C55E] text-white"><Check size={11} strokeWidth={3} /></span>{t}</li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={120}><AgenteEscribiendo /></Reveal>
        </div>
      </section>

      {/* API y Webhooks */}
      <ApiConexiones waHref={waApiHref} btn={BTN} btnGhost={BTN_GHOST} eyebrow={EYEBROW} h2={H2} />

      {/* Resultados */}
      <section id="prueba" className="mx-auto max-w-[1160px] px-5 py-20">
        <Reveal>
          <div className="mx-auto mb-10 max-w-[640px] text-center">
            <p className={EYEBROW}>Resultados</p>
            <h2 className={H2}>Negocios reales, en toda Latinoamérica</h2>
          </div>
        </Reveal>
        <div className="grid gap-6 md:grid-cols-[1.1fr_.9fr]">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              [5000, "+", "", "negocios activos"],
              [100000, "+", "", "mensajes al día"],
              [2, "", " seg", "para atender a tu cliente"],
              [24, "", "/7", "activo, todos los días"],
            ].map(([n, pre, suf, label], i) => (
              <Reveal key={String(label)} delay={i * 80}>
                <div className="rounded-[22px] border border-border bg-surface p-6 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
                  <Contador hasta={n as number} prefijo={pre as string} sufijo={suf as string} className="block font-dash-display text-[48px] font-bold leading-none tracking-[-.03em] text-foreground" />
                  <span className="text-[13px] text-muted">{label}</span>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal delay={200}><Testimonios /></Reveal>
        </div>
      </section>

      {/* Planes */}
      <section id="planes" className="border-y border-border bg-[#071C15] py-20">
        <div className="mx-auto max-w-[1160px] px-5">
          <Reveal>
            <div className="mx-auto mb-10 max-w-[640px] text-center">
              <p className={EYEBROW}>Planes</p>
              <h2 className={H2}>Un plan para cada etapa de tu negocio</h2>
              <p className="mt-3 text-muted">Precios en pesos colombianos. Cambias de plan cuando quieras.</p>
            </div>
          </Reveal>
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((plan, i) => {
              const featured = Boolean(plan.badge_label);
              return (
                <Reveal key={plan.id} delay={i * 100} className="h-full">
                  <div
                    className={`relative flex h-full flex-col rounded-[26px] p-2 transition duration-300 motion-safe:hover:-translate-y-1 ${
                      featured ? "bg-[linear-gradient(160deg,#0B6B4F,#064E3B)] text-white shadow-[0_28px_60px_rgba(6,78,59,0.3)]" : "border border-border bg-[#0A231B]"
                    }`}
                  >
                    <div className={`relative rounded-[20px] p-6 ${featured ? "bg-white/8 ring-1 ring-white/15" : "border border-border bg-[#04140F]"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className={`font-dash-display text-xl font-bold tracking-[-.02em] ${featured ? "text-white" : "text-foreground"}`}>{plan.name}</h3>
                        {plan.badge_label && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#A3E635] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] text-[#064E3B]">
                            <Sparkles size={11} /> {plan.badge_label}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex items-baseline gap-1.5">
                        <span className={`font-dash-display text-[40px] font-bold leading-none tracking-[-.03em] ${featured ? "text-white" : "text-foreground"}`}>${formatCents(plan.price_cents)}</span>
                        <span className={`text-[13px] ${featured ? "text-[#D1FAE5]" : "text-muted"}`}>{plan.currency} / {planCycleLabel(plan.billing_cycle)}</span>
                      </div>
                      <div className={`mt-1.5 min-h-4 text-xs font-semibold ${featured ? "text-[#A3E635]" : "text-[#4ADE80]"}`}>
                        {plan.compare_price_cents !== null && <span className="mr-2 font-normal opacity-70 line-through">${formatCents(plan.compare_price_cents)}</span>}
                        {plan.savings_cents !== null && <>Ahorras ${formatCents(plan.savings_cents)}</>}
                      </div>
                    </div>
                    <ul className={`grid flex-1 content-start gap-2.5 px-4 pb-4 pt-5 text-[13.5px] ${featured ? "text-[#ECFDF5]" : "text-foreground/90"}`}>
                      {plan.features.map((f, fi) => (
                        <li key={`${plan.id}-${fi}`} className="flex items-start gap-2.5">
                          <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full ${featured ? "bg-[#A3E635] text-[#064E3B]" : "bg-[#22C55E] text-white"}`}><Check size={10} strokeWidth={3} /></span>
                          {f}
                        </li>
                      ))}
                    </ul>
                    <div className="px-2 pb-2">
                      <Link href="/signup" className={`${featured ? BTN_LIMA : BTN} w-full justify-center`}>{featured ? `Empezar con ${plan.name}` : "Empezar"}</Link>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
          <p className="mt-7 flex flex-wrap items-center justify-center gap-2.5 text-[12.5px] text-muted">
            <span>Paga con cualquier tarjeta</span>
            <span className="inline-flex flex-wrap justify-center gap-1.5">
              {["VISA", "MASTERCARD", "AMEX", "DINERS"].map((t) => (
                <b key={t} className="rounded-[6px] border border-border bg-surface px-2 text-[10px] font-bold leading-[22px] tracking-[.06em] text-muted">{t}</b>
              ))}
            </span>
            <span>· también PSE, Nequi y transferencia</span>
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-[1160px] px-5 py-20">
        <Reveal>
          <div className="mx-auto mb-10 max-w-[640px] text-center">
            <Mascota expresion="sorprendido" className="mx-auto mb-2 h-[96px] w-auto" />
            <p className={EYEBROW}>Preguntas</p>
            <h2 className={H2}>Lo que más nos preguntan</h2>
          </div>
        </Reveal>
        <Reveal>
          <div className="mx-auto grid max-w-[780px] gap-3">
            {FAQ.map(([q, a], i) => (
              <details key={q} open={i === 0} className="group rounded-[18px] border border-border bg-surface px-5 shadow-[0_6px_20px_rgba(0,0,0,0.2)]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-[15px] font-semibold text-foreground">
                  {q}
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#22C55E]/15 text-lg text-[#4ADE80] transition group-open:rotate-45">+</span>
                </summary>
                <p className="mb-4 text-sm leading-[1.6] text-muted">{a}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Cierre */}
      <section className="px-5 pb-20">
        <Reveal>
          <div className="relative mx-auto grid max-w-[1160px] items-center gap-6 overflow-hidden rounded-[32px] bg-[linear-gradient(135deg,#064E3B,#0B6B4F_60%,#15803D)] px-7 py-12 text-white shadow-[0_30px_70px_rgba(6,78,59,0.3)] md:grid-cols-[1fr_auto] md:px-14">
            <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[#A3E635]/20 blur-3xl" />
            <div className="relative">
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#A3E635]">Empieza hoy</p>
              <h2 className="mt-2.5 font-dash-display text-[clamp(28px,4.2vw,48px)] font-bold leading-[1.08] tracking-[-.02em] text-balance">Lleva tu negocio en el celular, pero con sistema.</h2>
              <p className="mb-6 mt-3 max-w-[52ch] text-[#D1FAE5]">Crea tu cuenta, conecta tu número y responde en 2 segundos, 24/7, desde el computador o el celular. Tus agentes de IA atienden. Tú cierras.</p>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/signup" className={BTN_LIMA}>Crear mi cuenta <ArrowRight size={16} /></Link>
                <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-white/10">
                  <WhatsAppIcon size={16} /> Hablar con ventas
                </a>
              </div>
            </div>
            <div className="relative mx-auto grid size-[190px] place-items-center rounded-full bg-white/95 shadow-[0_20px_50px_rgba(0,0,0,0.25)] md:size-[220px]">
              <Mascota expresion="celebrando" className="h-[150px] w-auto md:h-[175px]" />
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-border bg-[#030F0B] py-8 text-[12.5px] text-muted">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-5 px-5">
          <div className="flex flex-col gap-2">
            <Logo tam={30} />
            <span>© {new Date().getFullYear()} Bybluee CRM · Colombia · Para toda Latinoamérica</span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="flex flex-wrap gap-x-3">
              <Link href="/privacidad" className="hover:text-foreground">Privacidad</Link>
              <Link href="/terminos" className="hover:text-foreground">Términos</Link>
              <Link href="/politica-de-devoluciones" className="hover:text-foreground">Devoluciones</Link>
              <Link href="/eliminar-datos" className="hover:text-foreground">Eliminar datos</Link>
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">Soporte por WhatsApp</a>
            </span>
            <span>Recibimos todas las tarjetas · PSE · Nequi · Transferencia</span>
          </div>
          <div className="my-1 w-full border-t border-border pt-5">
            <InsigniaPartner compacta />
          </div>
          <SocialLinks />
        </div>
      </footer>
    </div>
  );
}
