import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A quien le escribe la plataforma sobre una cuenta: avisos de vencimiento
 * (plan de fidelidad) y codigos para restablecer la contraseña.
 *
 * Desde el 3 dic 2026 (decision de Sebastian) son TODOS los numeros del
 * espacio: el telefono con que se registro, el contacto principal que se marca
 * en el chat de Bybluee y los adicionales vinculados (hasta 5 en total, ver
 * migracion 0191). Antes, si habia principal, el de registro dejaba de recibir
 * (caso "Be Like Lina", 13 nov 2026): si el de registro resulta ser de otra
 * persona, se corrige el telefono del espacio, no se le quita a todos.
 */

const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");

/**
 * Los contactos con usuario de WhatsApp ("CO.123...") no reciben plantillas
 * por numero: solo cuentan los wa_id que son un numero.
 */
const ES_NUMERO = /^\d{8,15}$/;

/** Registro primero, luego los vinculados en su orden; sin repetidos ni vacios. */
export function unirTelefonos(registro: string | null | undefined, vinculados: (string | null | undefined)[]): string[] {
  const lista: string[] = [];
  const reg = digitos(registro);
  if (reg) lista.push(reg);
  for (const v of vinculados) {
    const d = digitos(v);
    if (ES_NUMERO.test(d) && !lista.includes(d)) lista.push(d);
  }
  return lista;
}

/**
 * `.in()` con todos los espacios (~180 ids) arma una URL tan larga que el
 * servidor responde 502 (visto el 3 dic 2026). Se consulta de a 40.
 * Un error no se calla: se registra, y ese espacio queda solo con lo que se
 * pudo leer (como minimo, el telefono de registro).
 */
const TAMANO_PARTE = 40;

async function porPartes<T>(
  ids: string[],
  consulta: (parte: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const filas: T[] = [];
  for (let i = 0; i < ids.length; i += TAMANO_PARTE) {
    const { data, error } = await consulta(ids.slice(i, i + TAMANO_PARTE));
    if (error) console.error("telefonos del espacio: no se pudo consultar", error.message);
    filas.push(...(data ?? []));
  }
  return filas;
}

export type EspacioConTelefono = {
  id: string;
  phone_e164?: string | null;
  phone?: string | null;
  cliente_contact_id?: string | null;
};

/** Numeros (solo digitos) de cada espacio: registro, principal y adicionales. */
export async function telefonosDeEspacios(
  admin: SupabaseClient,
  espacios: EspacioConTelefono[]
): Promise<Map<string, string[]>> {
  const ids = espacios.map((e) => e.id);
  const extras = await porPartes(ids, (parte) =>
    admin.from("espacio_contactos_extra").select("workspace_id, contact_id, created_at").in("workspace_id", parte)
  );

  const extrasDe = new Map<string, string[]>();
  for (const x of [...extras].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    const lista = extrasDe.get(x.workspace_id as string) ?? [];
    lista.push(x.contact_id as string);
    extrasDe.set(x.workspace_id as string, lista);
  }

  const contactoIds = [
    ...new Set([
      ...espacios.map((e) => e.cliente_contact_id).filter((c): c is string => !!c),
      ...[...extrasDe.values()].flat(),
    ]),
  ];
  const contactos = await porPartes(contactoIds, (parte) => admin.from("contacts").select("id, wa_id").in("id", parte));
  const waIdDe = new Map(contactos.map((c) => [c.id as string, c.wa_id as string]));

  const resultado = new Map<string, string[]>();
  for (const e of espacios) {
    const vinculados = [e.cliente_contact_id, ...(extrasDe.get(e.id) ?? [])].map((c) => (c ? waIdDe.get(c) : null));
    resultado.set(e.id, unirTelefonos(e.phone_e164 || e.phone, vinculados));
  }
  return resultado;
}
