"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { BOTON_AVISO, ENLACE_AVISO, PantallaAviso } from "@/components/ui/pantalla-aviso";
import { esErrorDeVersion, recargarPorVersion } from "@/lib/version/recarga";
import { reportarErrorDelNavegador } from "@/lib/errores/reportar-error";

/** Error de render en cualquier ruta: misma familia visual que "Sin conexion". */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("error de pagina:", error);
    reportarErrorDelNavegador(error, "pagina");
    // Version vieja abierta tras un despliegue: recargar la arregla (una vez).
    if (esErrorDeVersion(`${error?.name ?? ""} ${error?.message ?? ""}`)) recargarPorVersion();
  }, [error]);

  return (
    <PantallaAviso
      icono={<RefreshCw size={44} strokeWidth={2} />}
      titulo="Algo no cargó"
      texto="Tuvimos un problema al abrir esta pantalla. Tus datos están a salvo; inténtalo de nuevo."
    >
      <button type="button" onClick={reset} className={BOTON_AVISO}>
        Reintentar
      </button>
      <Link href="/dashboard/inbox" className={ENLACE_AVISO}>
        Volver a la bandeja
      </Link>
    </PantallaAviso>
  );
}
