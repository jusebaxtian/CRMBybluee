"use client";

import { useId, type CSSProperties } from "react";
import { useTemporada } from "@/components/layout/usar-temporada";

/**
 * Logo de Bybluee (la cara de la mascota) con el accesorio de la temporada
 * (diciembre 2026, aprobado por Sebastian): luces y arbolito del 1 al 6,
 * velitas el 7, gorro del 8 al 23, gorro + estrella + regalo el 24 y 25, y
 * un 2027 dorado con confeti el 31 y el 1 de enero. Fuera de esas fechas es
 * el logo normal. Los accesorios se posicionan en % del logo, asi que sirven
 * en cualquier tamaño; el contenedor debe dejar ver lo que sobresale.
 */
export function LogoMascota({
  src = "/logo.png",
  className = "",
  imgClassName = "",
  style,
  alt = "",
}: {
  src?: string;
  /** Tamaño del logo (p. ej. "h-9 w-9"). */
  className?: string;
  /** Bordes y sombra de la imagen (p. ej. "rounded-[10px]"). */
  imgClassName?: string;
  style?: CSSProperties;
  alt?: string;
}) {
  const temporada = useTemporada();
  const id = useId().replace(/:/g, "");
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} aria-hidden={alt ? undefined : true} className={`block h-full w-full ${imgClassName}`} />
      {temporada === "diciembre" && <Diciembre id={id} />}
      {temporada === "velitas" && <Velitas id={id} />}
      {temporada === "navidad" && <Gorro />}
      {temporada === "nochebuena" && <Nochebuena />}
      {temporada === "ano_nuevo" && <AnoNuevo id={id} />}
    </span>
  );
}

const ACC = "pointer-events-none absolute overflow-visible";

/* ---------------------------------------------------------------- 1 al 6: luces y arbolito */

const BOMBILLOS: [number, number, string][] = [
  [13.5, 22, "#ff4d5e"],
  [33.5, 28, "#ffc233"],
  [53.5, 24, "#4dc3ff"],
  [74.5, 16, "#a3e635"],
  [95.5, 12, "#ff4d5e"],
  [115.5, 20, "#ffc233"],
];

function Diciembre({ id }: { id: string }) {
  return (
    <>
      <svg aria-hidden className={ACC} style={{ left: "-14%", top: "-20%", width: "128%" }} viewBox="0 0 128 40">
        <path d="M2 8 Q32 30 64 14 Q96 -2 126 20" fill="none" stroke="#0b3d2c" strokeWidth="2.2" />
        {BOMBILLOS.map(([x, y, c], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="9" fill={c} opacity=".22" className="marca-titilar" style={{ animationDelay: `${i * 0.25}s` }} />
            <rect x={x - 1.5} y={y - 7} width="3" height="3" fill="#0b3d2c" />
            <ellipse cx={x} cy={y} rx="4" ry="5.5" fill={c} />
          </g>
        ))}
      </svg>
      <Arbolito id={id} />
    </>
  );
}

function Arbolito({ id }: { id: string }) {
  return (
    <svg aria-hidden className={ACC} style={{ right: "-28%", bottom: "-16%", width: "54%" }} viewBox="0 0 60 80">
      <defs>
        <linearGradient id={`arb-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#16a34a" />
          <stop offset="1" stopColor="#0f6b33" />
        </linearGradient>
      </defs>
      <path d="M30 6 L48 32 L40 32 L54 52 L44 52 L58 70 L2 70 L16 52 L6 52 L20 32 L12 32Z" fill={`url(#arb-${id})`} stroke="#04140f" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="25" y="70" width="10" height="8" rx="1.5" fill="#7c4a1e" />
      <path d="M30 0 L32 5 L37 5 L33 8 L34.5 13 L30 10 L25.5 13 L27 8 L23 5 L28 5Z" fill="#ffc233" />
      <circle cx="24" cy="28" r="2.6" fill="#ff4d5e" />
      <circle cx="36" cy="40" r="2.6" fill="#ffc233" />
      <circle cx="20" cy="46" r="2.6" fill="#4dc3ff" />
      <circle cx="40" cy="58" r="2.6" fill="#ff4d5e" />
      <circle cx="18" cy="62" r="2.6" fill="#a3e635" />
      <circle cx="30" cy="52" r="2.2" fill="#fff4c2" />
    </svg>
  );
}

/* ---------------------------------------------------------------- 7: velitas */

function Vela({ id, franjas }: { id: string; franjas: [string, string] }) {
  return (
    <>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor="#ffd27a" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffb547" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="18" r="17" fill={`url(#${id})`} className="marca-titilar" />
      <path d="M20 4 C26 13 26 20 20 25 C14 20 14 13 20 4Z" fill="#ffb547" />
      <path d="M20 11 C23 16 23 20 20 23 C17 20 17 16 20 11Z" fill="#fff4c2" />
      <line x1="20" y1="25" x2="20" y2="29" stroke="#3b2a12" strokeWidth="1.6" />
      <rect x="12" y="29" width="16" height="40" rx="3" fill="#fff8e8" />
      <rect x="12" y="38" width="16" height="4" fill={franjas[0]} />
      <rect x="12" y="50" width="16" height="4" fill={franjas[1]} />
      <rect x="6" y="68" width="28" height="7" rx="3.5" fill="#0b6b4f" />
    </>
  );
}

function Velitas({ id }: { id: string }) {
  return (
    <>
      <svg aria-hidden className={ACC} style={{ left: "-22%", bottom: "-14%", width: "40%" }} viewBox="0 0 40 80">
        <Vela id={`vela1-${id}`} franjas={["#22c55e", "#a3e635"]} />
      </svg>
      <svg aria-hidden className={ACC} style={{ right: "-18%", bottom: "-12%", width: "32%" }} viewBox="0 0 40 80">
        <Vela id={`vela2-${id}`} franjas={["#a3e635", "#22c55e"]} />
      </svg>
    </>
  );
}

/* ---------------------------------------------------------------- 8 al 23: gorro; 24 y 25: gorro + estrella + regalo */

function Gorro() {
  return (
    <svg aria-hidden className={ACC} style={{ left: "1%", top: "-36%", width: "94%", transform: "rotate(-10deg)" }} viewBox="0 0 120 90">
      <path d="M12 70 C18 36 48 8 86 10 C99 11 108 21 104 34 C91 26 72 34 62 70 Z" fill="#e63946" />
      <path d="M62 70 C70 40 88 28 104 34 C100 26 92 22 84 22 C70 26 58 46 54 70Z" fill="#b5212f" opacity=".55" />
      <rect x="4" y="60" width="80" height="22" rx="11" fill="#fff" />
      <circle cx="105" cy="37" r="11.5" fill="#fff" />
    </svg>
  );
}

function Nochebuena() {
  return (
    <>
      <Gorro />
      <svg aria-hidden className={ACC} style={{ left: "-20%", top: "-8%", width: "28%" }} viewBox="-12 -12 24 24">
        <path d="M0 -11 L3 -3 L11 -3 L4.5 2 L7 10 L0 5 L-7 10 L-4.5 2 L-11 -3 L-3 -3Z" fill="#ffc233" className="marca-titilar" />
      </svg>
      <svg aria-hidden className={ACC} style={{ right: "-22%", bottom: "-18%", width: "48%" }} viewBox="0 0 60 60">
        <rect x="6" y="22" width="48" height="34" rx="5" fill="#22c55e" stroke="#04140f" strokeWidth="1.2" />
        <rect x="2" y="14" width="56" height="12" rx="4" fill="#4ade80" stroke="#04140f" strokeWidth="1.2" />
        <rect x="26" y="14" width="8" height="42" fill="#a3e635" />
        <path d="M30 14 C20 2 10 6 16 13 Z M30 14 C40 2 50 6 44 13 Z" fill="#a3e635" />
      </svg>
    </>
  );
}

/* ---------------------------------------------------------------- 31 y 1: ¡Feliz 2027! */

function AnoNuevo({ id }: { id: string }) {
  return (
    <>
      <svg aria-hidden className={ACC} style={{ left: "-22%", top: "-20%", width: "144%", height: "150%" }} viewBox="0 0 144 150">
        <rect x="8" y="30" width="7" height="3" rx="1" fill="#a3e635" transform="rotate(30 11 31)" />
        <rect x="2" y="78" width="7" height="3" rx="1" fill="#ffc233" transform="rotate(-25 5 79)" />
        <circle cx="20" cy="120" r="3" fill="#22c55e" />
        <rect x="128" y="96" width="7" height="3" rx="1" fill="#ffc233" transform="rotate(40 131 97)" />
        <circle cx="136" cy="60" r="2.6" fill="#a3e635" />
        <rect x="120" y="134" width="7" height="3" rx="1" fill="#4ade80" transform="rotate(-30 123 135)" />
      </svg>
      <svg aria-hidden className={ACC} style={{ left: "-8%", top: "-42%", width: "116%" }} viewBox="0 0 120 52">
        <defs>
          <linearGradient id={`oro-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff1a8" />
            <stop offset=".45" stopColor="#ffc233" />
            <stop offset="1" stopColor="#d98a00" />
          </linearGradient>
        </defs>
        <line x1="30" y1="44" x2="38" y2="52" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        <line x1="90" y1="44" x2="82" y2="52" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        <text
          x="60"
          y="40"
          textAnchor="middle"
          fontFamily="var(--font-poppins), Poppins, 'Arial Black', sans-serif"
          fontWeight="800"
          fontSize="40"
          letterSpacing="-1"
          fill={`url(#oro-${id})`}
          stroke="#064e3b"
          strokeWidth="3"
          paintOrder="stroke"
        >
          2027
        </text>
        <path transform="translate(112 8)" d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5Z" fill="#fff4c2" className="marca-titilar" />
        <path transform="translate(8 12)" d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1Z" fill="#a3e635" />
      </svg>
    </>
  );
}
