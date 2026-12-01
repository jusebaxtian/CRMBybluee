"use client";

import { MessageSquare, ShieldAlert } from "lucide-react";
import { irAlChatDelCliente, stopImpersonation } from "@/app/actions/admin";
import { salirDeSoporte } from "@/app/actions/equipo-soporte";

/**
 * Barra del modo soporte. `equipo`: lo esta usando el equipo de soporte (0195),
 * no el administrador: sale a "Soporte a clientes" y no tiene "Ir al chat".
 */
export function ImpersonationBanner({ workspaceName, equipo = false }: { workspaceName: string; equipo?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-warning/15 px-8 py-2 text-sm">
      <div className="flex items-center gap-2 text-warning">
        <ShieldAlert size={16} />
        <span>
          Modo soporte: estás viendo el workspace de <strong>{workspaceName}</strong>{" "}
          {equipo ? "como equipo de soporte." : "como administrador."}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {/* Sale del modo soporte y abre MI chat con el cliente dueño de este espacio. */}
        {!equipo && <form action={irAlChatDelCliente}>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-md border border-warning/40 px-3 py-1 text-xs font-medium text-warning hover:bg-warning/10"
          >
            <MessageSquare size={13} />
            Ir al chat
          </button>
        </form>}
        <form action={equipo ? salirDeSoporte : stopImpersonation}>
          <button
            type="submit"
            className="rounded-md border border-warning/40 px-3 py-1 text-xs font-medium text-warning hover:bg-warning/10"
          >
            Salir del modo soporte
          </button>
        </form>
      </div>
    </div>
  );
}
