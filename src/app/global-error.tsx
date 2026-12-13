"use client";

import { useEffect } from "react";
import { esErrorDeVersion, recargarPorVersion } from "@/lib/version/recarga";
import { reportarErrorDelNavegador } from "@/lib/errores/reportar-error";

/**
 * Error que tumba hasta el layout raiz (1 dic 2026). Si es por una version
 * vieja abierta tras un despliegue, recarga sola una vez; si no, ofrece
 * recargar. Reemplaza al layout, por eso trae su propio <html>.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("error global:", error);
    reportarErrorDelNavegador(error, "global");
    if (esErrorDeVersion(`${error?.name ?? ""} ${error?.message ?? ""}`)) recargarPorVersion();
  }, [error]);

  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#04140f", color: "#ecfdf5", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Algo no cargó</h1>
          <p style={{ color: "#9fbfb2", margin: "0 0 18px", fontSize: 14 }}>Tus datos están a salvo. Recarga para continuar.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ background: "#22c55e", color: "#04140f", border: 0, borderRadius: 999, padding: "10px 20px", fontWeight: 700, cursor: "pointer" }}
          >
            Recargar
          </button>
        </div>
      </body>
    </html>
  );
}
