"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Link2, MessageSquare, Users, MoreHorizontal } from "lucide-react";

const items = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, moduleKey: null },
  { href: "/dashboard/inbox", label: "Chats", icon: MessageSquare, moduleKey: "inbox" },
  { href: "/dashboard/contacts", label: "Contactos", icon: Users, moduleKey: "contacts" },
  { href: "/dashboard/settings", label: "Más", icon: MoreHorizontal, moduleKey: "settings" },
];

export function MobileBottomNav({
  workspaceRole,
  esVendedor = false,
  billingLocked = false,
  enabledModules = [],
  unreadMessagesCount = 0,
  sinConexion = false,
}: {
  workspaceRole?: string | null;
  esVendedor?: boolean;
  billingLocked?: boolean;
  enabledModules?: string[];
  unreadMessagesCount?: number;
  /** Ningun numero conectado: boton verde "Conectar" en el centro. */
  sinConexion?: boolean;
}) {
  const pathname = usePathname();

  // A conversation is open full-screen — hide the bar so it doesn't eat
  // space from the chat, mirroring the sidebar's mobile behavior.
  const conversationOpen =
    pathname.startsWith("/dashboard/inbox/") && pathname !== "/dashboard/inbox";
  if (conversationOpen) return null;

  const visibleItems = items.filter((item) =>
    billingLocked
      ? item.href === "/dashboard/billing"
      : workspaceRole !== "agent" ||
        item.href === "/dashboard/inbox" ||
        (esVendedor && (item.href === "/dashboard" || item.href === "/dashboard/contacts"))
  );

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-stretch border-t border-border bg-surface lg:hidden">
      {visibleItems.map(({ href, label, icon: Icon, moduleKey }, i) => {
        const locked = moduleKey !== null && !enabledModules.includes(moduleKey);
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);

        const content = (
          <span
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] ${
              locked
                ? "text-muted/50"
                : active
                  ? "font-semibold text-primary"
                  : "text-muted"
            }`}
          >
            <span className="relative">
              <Icon size={20} />
              {href === "/dashboard/inbox" && !locked && unreadMessagesCount > 0 && (
                <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-success px-0.5 text-[8px] font-medium text-white">
                  {unreadMessagesCount > 99 ? "99+" : unreadMessagesCount}
                </span>
              )}
            </span>
            {label}
          </span>
        );

        const boton = locked ? (
          <div className="flex flex-1">
            {content}
          </div>
        ) : (
          <Link href={href} prefetch={false} className="flex flex-1">
            {content}
          </Link>
        );
        return (
          <Fragment key={href}>
            {sinConexion && !billingLocked && i === Math.floor(visibleItems.length / 2) && (
              <Link
                href="/dashboard?conectar=1"
                prefetch={false}
                className="relative flex flex-1 flex-col items-center justify-end pb-[7px] text-[10px] font-bold text-dash-green-text"
              >
                <span className="absolute -top-5 flex h-[46px] w-[46px] items-center justify-center rounded-full border-4 border-surface bg-dash-green text-dash-on-green">
                  <Link2 size={20} aria-hidden />
                </span>
                Conectar
              </Link>
            )}
            {boton}
          </Fragment>
        );
      })}
    </nav>
  );
}
