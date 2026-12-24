"use client";

import { ChevronDown, Menu } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { CentroDeNotificaciones } from "@/components/notifications/centro-de-notificaciones";
import { ChangePasswordButton } from "@/components/account/change-password-button";
import { EtiquetaDeTemporada } from "@/components/layout/etiqueta-de-temporada";

type Notification = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read: boolean;
  cta_label?: string | null;
  cta_url?: string | null;
};

export function Topbar({
  workspaceName,
  demo = null,
  userEmail,
  notifications,
  workspaceId = null,
  impersonatedOwnerId = null,
  onMenuClick,
}: {
  workspaceName: string;
  /** Cuenta DEMO: se muestra una insignia junto al nombre. */
  demo?: { diasRestantes: number | null } | null;
  userEmail: string;
  notifications: Notification[];
  workspaceId?: string | null;
  impersonatedOwnerId?: string | null;
  onMenuClick?: () => void;
}) {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-2.5 sm:px-8 sm:py-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-hover hover:text-foreground lg:hidden"
        >
          <Menu size={18} />
        </button>
        <div>
          {/* La etiqueta de temporada va junto al titulo: aqui se ve en PC, tablet y celular
              (en el menu lateral se montaba sobre la marca). */}
          <div className="flex items-center gap-2">
            <h1 className="sr-only text-base font-semibold text-foreground sm:not-sr-only sm:text-lg">Dashboard</h1>
            <EtiquetaDeTemporada />
          </div>
          <p className="hidden text-xs text-muted sm:block">Resumen general de tu cuenta</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3">
        <CentroDeNotificaciones />
        <NotificationBell notifications={notifications} />

        <div className="group relative">
          <div className="flex cursor-default items-center gap-2 rounded-lg border border-border px-2 py-1.5 sm:px-3">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-xs font-semibold text-white">
              {workspaceName.charAt(0).toUpperCase()}
            </div>
            <span className="hidden text-sm text-foreground sm:inline">{workspaceName}</span>
            {demo && (
              <span title="Cuenta DEMO: actívate un plan para tener los beneficios ilimitados" className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[10.5px] font-bold leading-none text-pink-500">
                DEMO
              </span>
            )}
            <ChevronDown size={14} className="text-muted" />
          </div>
          <div className="invisible absolute right-0 z-10 mt-2 w-56 rounded-lg border border-border bg-surface p-2 opacity-0 shadow-lg transition-opacity group-hover:visible group-hover:opacity-100">
            <p className="truncate px-2 py-1 text-xs text-muted">{userEmail}</p>
            <ChangePasswordButton
              impersonatedOwnerId={impersonatedOwnerId}
              workspaceId={workspaceId}
            />
            <form action={logout}>
              <button
                type="submit"
                className="w-full rounded-md px-2 py-1.5 text-left text-sm text-foreground hover:bg-surface-hover"
              >
                Cerrar sesión
              </button>
            </form>
          </div>
        </div>
      </div>
    </header>
  );
}
