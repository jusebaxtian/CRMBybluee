import { cuantasVariables, type VariableDePlantilla } from "@/lib/contactos/variables";

/**
 * "Probar plantilla": manda una plantilla aprobada a un numero cualquiera para
 * ver como llega. Los datos de las variables los escribe la persona, porque no
 * hay un contacto de donde sacarlos.
 */

export type BotonDePlantilla = { type: "URL" | "QUICK_REPLY"; text: string; url?: string };

type PlantillaDePrueba = {
  body_text: string | null;
  variable_count?: number | null;
  variables_origen?: VariableDePlantilla[] | null;
  buttons?: BotonDePlantilla[] | null;
};

/** Meta rechaza saltos de linea, tabulaciones y muchos espacios seguidos en un dato. */
function limpiar(valor: unknown): string {
  return typeof valor === "string" ? valor.replace(/\s+/g, " ").trim().slice(0, 200) : "";
}

export function variablesDe(t: PlantillaDePrueba): number {
  return Math.max(t.variable_count ?? 0, cuantasVariables(t.body_text ?? ""));
}

/** El boton cuyo enlace lleva un dato al final, o -1. */
export function botonConDato(buttons: BotonDePlantilla[] | null | undefined): number {
  return (buttons ?? []).findIndex((b) => b.type === "URL" && !!b.url?.includes("{{1}}"));
}

/** Los datos con los que se abre el formulario: el ejemplo aprobado por Meta, si lo hay. */
export function datosDeEjemplo(t: PlantillaDePrueba): string[] {
  return Array.from({ length: variablesDe(t) }, (_, i) => {
    const v = t.variables_origen?.[i];
    const ejemplo = limpiar(v?.ejemplo);
    if (ejemplo) return ejemplo;
    return (v?.origen ?? (i === 0 ? "nombre" : "")) === "nombre" ? "Carlos" : `Dato ${i + 1}`;
  });
}

export function parametrosDePrueba(
  t: PlantillaDePrueba,
  datos: unknown,
  datoDelBoton: unknown
):
  | { error: string }
  | { bodyParams: string[] | undefined; buttonUrlParam: { index: number; value: string } | undefined } {
  const cuantas = variablesDe(t);
  const lista = Array.isArray(datos) ? datos : [];
  const limpios = Array.from({ length: cuantas }, (_, i) => limpiar(lista[i]));
  const vacia = limpios.findIndex((v) => !v);
  if (vacia >= 0) return { error: `Escribe un dato de ejemplo para la variable ${vacia + 1}.` };

  const index = botonConDato(t.buttons);
  const valor = limpiar(datoDelBoton);
  if (index >= 0 && !valor) return { error: "Escribe el dato que va en el enlace del botón." };

  return {
    bodyParams: cuantas > 0 ? limpios : undefined,
    buttonUrlParam: index >= 0 ? { index, value: valor } : undefined,
  };
}
