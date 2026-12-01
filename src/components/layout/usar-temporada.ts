"use client";

import { useSyncExternalStore } from "react";
import { esTemporada, temporadaActiva, type IdTemporada } from "@/lib/temporadas/temporadas";

/** Se vuelve a evaluar cada minuto: la temporada aparece y se quita sola, sin recargar. */
function suscribir(avisar: () => void) {
  const t = setInterval(avisar, 60_000);
  return () => clearInterval(t);
}

function activaAhora(): IdTemporada | null {
  // `?vista=navidad` (o cualquier otra) deja ver la temporada antes de la fecha (solo en el navegador).
  if (typeof window !== "undefined") {
    const forzada = new URLSearchParams(window.location.search).get("vista");
    if (esTemporada(forzada)) return forzada;
  }
  return temporadaActiva();
}

/** La temporada de hoy (hora de Bogota), o null. La usan la etiqueta y el logo de la mascota. */
export function useTemporada(): IdTemporada | null {
  return useSyncExternalStore(suscribir, activaAhora, () => temporadaActiva());
}
