"use client";

import { useEffect, useState, type RefObject } from "react";

/** Cuanto antes de verse se empieza a cargar, para que al llegar ya este listo. */
const MARGEN_PX = 200;

/** Cuanto debe quedarse cerca: lo que solo pasa al desplazarse no se baja. */
const ESPERA_MS = 150;

function contenedorConScroll(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Dice si un elemento ya esta en pantalla o a punto de estarlo. Una vez que
 * si, se queda en si.
 *
 * Lo usan los audios y videos del chat: antes cada uno empezaba a bajar al
 * abrir la conversacion (hay chats con 150), y el que la persona tocaba se
 * quedaba en la fila detras de todos los demas. Medido el 15 dic 2026 en
 * Chrome: con 60 audios cargando, el que se toca tarda de 2,5 a 10 s en sonar;
 * con 10, cerca de 1 s.
 */
export function useCercaDePantalla(ref: RefObject<Element | null>): boolean {
  const [cerca, setCerca] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || cerca) return;
    // El margen solo cuenta sobre `root`: con la ventana como raiz, el
    // recorte del contenedor del chat lo dejaria en cero.
    let espera: ReturnType<typeof setTimeout> | undefined;
    const observador = new IntersectionObserver(
      (entradas) => {
        clearTimeout(espera);
        if (entradas.at(-1)?.isIntersecting) espera = setTimeout(() => setCerca(true), ESPERA_MS);
      },
      { root: contenedorConScroll(el), rootMargin: `${MARGEN_PX}px 0px` }
    );
    observador.observe(el);
    return () => {
      clearTimeout(espera);
      observador.disconnect();
    };
  }, [ref, cerca]);

  return cerca;
}
