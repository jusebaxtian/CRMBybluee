import { redirect } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, Bell, CreditCard, Package, ArrowLeftRight, Image as ImageIcon, LifeBuoy, MessageSquare, PlaySquare, HeartHandshake, BellRing, Handshake, Flame, Bot } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/admin";
import { logout } from "@/app/actions/auth";
import { MenuMovilAdmin } from "@/components/admin/menu-movil";
import { LogoMascota } from "@/components/marketing/logo-mascota";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const isAdmin = await isPlatformAdmin(supabase);
  if (!isAdmin) redirect("/dashboard");

  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      {/* Celular: barra superior con el menu completo. El menu lateral es solo de escritorio. */}
      <MenuMovilAdmin correo={user.email ?? ""} />
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface md:flex">
        <div className="flex items-center gap-2 px-6 py-6">
          <LogoMascota alt="Bybluee" className="h-8 w-8" imgClassName="rounded-lg" />
          <div>
            <p className="text-lg font-semibold text-foreground">ByBluee</p>
            <p className="text-xs text-muted">Panel admin</p>
          </div>
        </div>
        <nav className="flex-1 px-3">
          <Link
            href="/admin"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <LayoutDashboard size={18} />
            Workspaces
          </Link>
          <Link
            href="/admin/notifications"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <Bell size={18} />
            Notificaciones
          </Link>
          <Link
            href="/admin/avisos-celular"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <BellRing size={18} />
            Avisos del celular
          </Link>
          <Link
            href="/admin/leads"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <Flame size={18} />
            Leads
          </Link>
          <Link
            href="/admin/agente-juanes"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <Bot size={18} />
            Agente Juanes
          </Link>
          <Link
            href="/admin/payments"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <CreditCard size={18} />
            Pagos
          </Link>
          <Link
            href="/admin/vendedores"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <Handshake size={18} />
            Vendedores
          </Link>
          <Link
            href="/admin/plans"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <Package size={18} />
            Planes
          </Link>
          <Link
            href="/admin/whatsapp"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <MessageSquare size={18} />
            WhatsApp Admin
          </Link>
          <Link
            href="/admin/fidelidad"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <HeartHandshake size={18} />
            Plan de fidelidad
          </Link>
          <Link
            href="/admin/banner"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <ImageIcon size={18} />
            Banner
          </Link>
          <Link
            href="/admin/tutoriales"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <PlaySquare size={18} />
            Capacitaciones
          </Link>
          <Link
            href="/admin/tutoriales"
            className="flex items-center gap-2 rounded-lg py-1.5 pl-10 pr-3 text-xs text-muted hover:bg-surface-hover hover:text-foreground"
          >
            Cursos y videos
          </Link>
          <Link
            href="/admin/tutoriales/onboarding"
            className="flex items-center gap-2 rounded-lg py-1.5 pl-10 pr-3 text-xs text-muted hover:bg-surface-hover hover:text-foreground"
          >
            Onboarding
          </Link>
          <Link
            href="/admin/support"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <LifeBuoy size={18} />
            Ayuda / Soporte
          </Link>
        </nav>
        <div className="px-3 pb-2">
          <Link
            href="/dashboard"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-primary hover:bg-surface-hover"
          >
            <ArrowLeftRight size={18} />
            Volver a mi CRM
          </Link>
        </div>
        <div className="border-t border-border p-4">
          <p className="mb-2 truncate text-xs text-muted">{user.email}</p>
          <form action={logout}>
            <button
              type="submit"
              className="w-full rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-surface-hover"
            >
              Cerrar sesión
            </button>
          </form>
        </div>
      </aside>
      {/* min-w-0: sin esto una tabla ancha estira el panel mas alla de la pantalla y se corta a la derecha. */}
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
