/**
 * Manda al servidor el detalle de un error que tumbo una pantalla. Nunca lanza
 * ni bloquea: si falla el envio, el usuario igual ve la pantalla de aviso.
 */
export function reportarErrorDelNavegador(error: { name?: string; message?: string; stack?: string } | null | undefined, tipo: "pagina" | "global") {
  try {
    const cuerpo = JSON.stringify({
      tipo,
      ruta: typeof location !== "undefined" ? location.pathname : "",
      mensaje: `${error?.name ?? ""}: ${error?.message ?? ""}`,
      pila: error?.stack ?? "",
    });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/error-cliente", new Blob([cuerpo], { type: "application/json" }));
    } else {
      void fetch("/api/error-cliente", { method: "POST", body: cuerpo, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Nada: reportar es opcional.
  }
}
