"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// useLayoutEffect avisa en el servidor; este alias evita el aviso y mide antes de pintar.
const useAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Alto de la barra de abajo del celular (h-14), que solo existe en la lista. */
const BARRA_INFERIOR_PX = 56;
/** Debajo de este ancho (lg de Tailwind) la bandeja es una sola columna. */
const ANCHO_ESCRITORIO = 1024;

export function InboxShell({
  list,
  children,
}: {
  list: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const conversationOpen = pathname !== "/dashboard/inbox";
  const raiz = useRef<HTMLDivElement>(null);

  // The mobile bottom nav is hidden while a conversation is open full-screen
  // (see MobileBottomNav), so only the list view needs its height reduced to
  // make room for it.
  // Alturas de respaldo (antes de medir y en escritorio).
  const heightClass = conversationOpen
    ? "h-[calc(100vh-3.75rem)] sm:h-[calc(100vh-4rem)]"
    : "h-[calc(100vh-3.75rem-3.5rem)] sm:h-[calc(100vh-4rem-3.5rem)] lg:h-[calc(100vh-4rem)]";

  // 2 dic 2026: en el celular el chat se salia por abajo (el cuadro para escribir
  // quedaba fuera de la pantalla y habia que subir y bajar). La altura era
  // "toda la pantalla menos 3,75 rem", que solo es exacta si arriba no hay nada
  // mas: la franja de la hora del iPhone, un aviso o la barra de la temporada la
  // descuadraban. Ahora se mide lo que de verdad se ve: la pantalla visible
  // (descontando el teclado) menos lo que hay encima, y el chat ocupa justo eso.
  useAntesDePintar(() => {
    const el = raiz.current;
    if (!el) return;
    const ajustar = () => {
      if (window.innerWidth >= ANCHO_ESCRITORIO) {
        el.style.height = "";
        el.style.position = "";
        el.style.transform = "";
        return;
      }
      const vv = window.visualViewport;
      const visible = vv?.height ?? window.innerHeight;
      if (conversationOpen) {
        // Como WhatsApp: el chat es una pantalla fija del tamano de lo que se ve. Al abrir
        // el teclado el iPhone mueve la pagina; aqui el chat sigue a la pantalla visible
        // (su alto y su desplazamiento) y el cuadro para escribir queda pegado al teclado.
        el.style.position = "fixed";
        el.style.left = "0";
        el.style.top = "0";
        el.style.width = "100%";
        el.style.zIndex = "45";
        const alto = `${Math.floor(visible)}px`;
        if (el.style.height !== alto) el.style.height = alto;
        el.style.transform = `translateY(${Math.round(vv?.offsetTop ?? 0)}px)`;
        return;
      }
      el.style.position = "";
      el.style.transform = "";
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      const alto = `${Math.max(280, Math.floor(visible - arriba - BARRA_INFERIOR_PX))}px`;
      if (el.style.height !== alto) el.style.height = alto;
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    window.addEventListener("orientationchange", ajustar);
    window.visualViewport?.addEventListener("resize", ajustar);
    window.visualViewport?.addEventListener("scroll", ajustar);
    // Si algo cambia ARRIBA del chat (un aviso que aparece, la barra de temporada, la
    // franja de la hora), se vuelve a medir. La pagina mantiene su alto aunque el
    // contenido crezca, asi que no basta con vigilar el body: se vigilan los bloques
    // que van antes del contenido.
    const columna = el.closest("main")?.parentElement ?? null;
    const main = el.closest("main");
    const tamano = typeof ResizeObserver !== "undefined" ? new ResizeObserver(ajustar) : null;
    // Los cambios de contenido, de clase o de estilo de lo que va antes del chat tambien
    // se detectan por mutaciones (no dependen de que el navegador este pintando).
    const cambiosArriba =
      typeof MutationObserver !== "undefined" ? new MutationObserver(() => ajustar()) : null;
    const vigilarHermanos = () => {
      tamano?.disconnect();
      cambiosArriba?.disconnect();
      if (!columna) return;
      for (const hijo of Array.from(columna.children)) {
        if (hijo === main) break;
        tamano?.observe(hijo);
        cambiosArriba?.observe(hijo, { subtree: true, childList: true, attributes: true, characterData: true });
      }
    };
    vigilarHermanos();
    const cambios =
      columna && typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            vigilarHermanos();
            ajustar();
          })
        : null;
    if (columna) cambios?.observe(columna, { childList: true });
    return () => {
      window.removeEventListener("resize", ajustar);
      window.removeEventListener("orientationchange", ajustar);
      window.visualViewport?.removeEventListener("resize", ajustar);
      window.visualViewport?.removeEventListener("scroll", ajustar);
      tamano?.disconnect();
      cambiosArriba?.disconnect();
      cambios?.disconnect();
      el.style.height = "";
      el.style.position = "";
      el.style.transform = "";
      el.style.zIndex = "";
    };
  }, [conversationOpen]);

  return (
    // Con un chat abierto en el celular se quita el relleno de abajo de la pagina
    // (pb-20 era para la barra inferior, que ahi esta oculta): sin el, la pagina no
    // se puede deslizar y el chat queda quieto en la pantalla.
    <div ref={raiz} className={`flex w-full bg-background ${heightClass} ${conversationOpen ? "-mb-20 lg:mb-0" : ""}`}>
      <div className={`${conversationOpen ? "hidden lg:flex" : "flex"} w-full lg:w-auto`}>
        {list}
      </div>
      <div className={`${conversationOpen ? "flex" : "hidden lg:flex"} flex-1 overflow-hidden`}>
        {children}
      </div>
    </div>
  );
}
