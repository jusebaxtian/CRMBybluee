import { startTransition, type FormEvent } from "react";

/**
 * onSubmit para un formulario con useActionState que se sigue editando despues
 * de guardar. Con <form action={...}> React 19 reinicia el formulario al
 * terminar, y las casillas vuelven a como estaban al abrir la pagina aunque se
 * hayan guardado bien: el siguiente guardado las apagaba de verdad (18 dic 2026).
 */
export function enviarSinReiniciar(accion: (datos: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    startTransition(() => accion(datos));
  };
}
