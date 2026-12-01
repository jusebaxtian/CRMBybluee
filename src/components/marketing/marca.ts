import type { CSSProperties } from "react";
import { Poppins } from "next/font/google";

/**
 * Linea grafica de diciembre 2026 (version oscura): Poppins y los tokens de
 * `.marca-oscura` (globals.css). La usan la pagina principal y las pantallas
 * de autenticacion. Poppins reemplaza dentro del bloque a las fuentes del
 * panel (font-dash-display y la fuente base).
 */
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-poppins" });

export const CLASE_MARCA = `marca-oscura ${poppins.variable}`;

export const ESTILO_MARCA: CSSProperties = {
  ["--font-space-grotesk" as string]: "var(--font-poppins)",
  ["--font-manrope" as string]: "var(--font-poppins)",
  ["--font-geist-sans" as string]: "var(--font-poppins)",
  fontFamily: "var(--font-poppins), system-ui, sans-serif",
};
