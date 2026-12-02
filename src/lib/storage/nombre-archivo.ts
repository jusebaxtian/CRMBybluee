/**
 * Nombre de archivo seguro para la ruta en el almacenamiento (2 dic 2026).
 *
 * El almacenamiento rechaza la ruta con "Invalid key" si el nombre trae
 * caracteres fuera de los permitidos: un comprobante llamado
 * "Transacción n.º 2972… (1).pdf" no se podia enviar. Aqui se quitan las
 * tildes, se cambia todo lo raro por guiones y se conserva la extension. Solo
 * afecta la ruta guardada: el nombre que ve el cliente en WhatsApp sigue siendo
 * el original.
 */
function limpiar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
}

export function nombreParaRuta(nombre: string): string {
  const original = nombre || "";
  const punto = original.lastIndexOf(".");
  const tieneExt = punto > 0 && punto < original.length - 1;
  const base = limpiar(tieneExt ? original.slice(0, punto) : original).slice(0, 100).replace(/[-.]+$/, "") || "archivo";
  const ext = tieneExt ? limpiar(original.slice(punto + 1)).slice(0, 12) : "";
  return ext ? `${base}.${ext}` : base;
}
