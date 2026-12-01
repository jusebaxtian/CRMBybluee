import Link from "next/link";
import type { ReactNode } from "react";
import { ProductPanel } from "@/components/auth/product-panel";
import { CLASE_MARCA, ESTILO_MARCA } from "@/components/marketing/marca";
import { LogoMascota } from "@/components/marketing/logo-mascota";

/**
 * Marco comun de las pantallas de autenticacion (login, registro,
 * recuperar y restablecer contraseña, completar registro), con la linea
 * grafica de diciembre 2026 en version oscura, igual que la pagina principal.
 *
 * Escritorio: dos columnas al 50 % — formulario a la izquierda, panel de la
 * marca con la mascota a la derecha. En tablet y movil el formulario ocupa
 * todo el ancho y el panel se oculta: lo que importa ahi es entrar rapido.
 */
export function AuthShell({
  titulo,
  descripcion,
  children,
  pie,
  ancho = "max-w-[400px]",
}: {
  titulo: string;
  descripcion?: string;
  children: ReactNode;
  /** Enlace inferior ("¿No tienes cuenta? Regístrate"). */
  pie?: ReactNode;
  ancho?: string;
}) {
  return (
    <div className={`${CLASE_MARCA} grid min-h-screen bg-background text-foreground lg:grid-cols-2`} style={ESTILO_MARCA}>
      <main className="relative flex flex-col overflow-hidden px-6 py-8 sm:px-10 lg:px-16 xl:px-24">
        <div aria-hidden className="pointer-events-none absolute -left-40 -top-40 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,#22C55E22,transparent_65%)]" />
        <Link href="/" className="relative flex w-fit items-center gap-2.5" aria-label="Bybluee CRM, inicio">
          <LogoMascota src="/marca/logo-cara-192.png" className="h-10 w-10" imgClassName="rounded-[12px] shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_6px_18px_rgba(34,197,94,0.25)]" />
          <span className="font-dash-display text-[18px] font-bold tracking-[-.01em]">
            Bybluee <span className="text-[#22C55E]">CRM</span>
          </span>
        </Link>

        <div className={`relative my-auto w-full ${ancho} py-10`}>
          <h1 className="font-dash-display text-[28px] font-bold leading-tight tracking-[-.02em] sm:text-[32px]">{titulo}</h1>
          {descripcion && <p className="mt-2 text-[14px] leading-relaxed text-muted">{descripcion}</p>}

          <div className="mt-8">{children}</div>

          {pie && <p className="mt-8 text-center text-[13.5px] text-muted">{pie}</p>}
        </div>
      </main>

      <aside className="hidden p-4 lg:block">
        <ProductPanel />
      </aside>
    </div>
  );
}
