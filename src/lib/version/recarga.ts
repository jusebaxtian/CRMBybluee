/**
 * Errores que aparecen cuando el navegador tiene abierta una version vieja y el
 * servidor ya cambio (archivos borrados o acciones que ya no existen). Con
 * ellos se recarga UNA vez para tomar la version nueva, nunca en bucle.
 */
export const PATRON_ERROR_DE_VERSION =
  /ChunkLoadError|Loading chunk [\w/-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to find Server Action|Server Action .* was not found/i;

export const CLAVE_RECARGA = "bybluee-recarga-version";
/** Si ya recargo hace menos de esto, no vuelve a recargar (evita bucles). */
export const ESPERA_ENTRE_RECARGAS_MS = 60_000;

export function esErrorDeVersion(texto: string | null | undefined): boolean {
  return !!texto && PATRON_ERROR_DE_VERSION.test(texto);
}

/** Recarga una sola vez por minuto. Devuelve true si recargo. */
export function recargarPorVersion(): boolean {
  try {
    const antes = Number(sessionStorage.getItem(CLAVE_RECARGA) || 0);
    if (Date.now() - antes < ESPERA_ENTRE_RECARGAS_MS) return false;
    sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
  } catch {
    // Sin sessionStorage (modo privado estricto): recarga igual, el riesgo de bucle es minimo.
  }
  window.location.reload();
  return true;
}

/**
 * Guardian que va en el <head>, antes de que cargue la app: si un archivo
 * /_next/static/ no carga (404 de una version borrada) o salta un error de
 * version, recarga una sola vez por minuto. Es texto porque corre antes de React.
 */
export const GUARDIAN_DE_VERSION = `(function(){
var P=${PATRON_ERROR_DE_VERSION.toString()};
var K=${JSON.stringify(CLAVE_RECARGA)},E=${ESPERA_ENTRE_RECARGAS_MS};
function r(){try{var a=+(sessionStorage.getItem(K)||0);if(Date.now()-a<E)return;sessionStorage.setItem(K,String(Date.now()))}catch(e){}location.reload()}
window.addEventListener("error",function(e){var t=e&&e.target;
if(t&&t!==window&&(t.tagName==="SCRIPT"||t.tagName==="LINK")){var u=t.src||t.href||"";if(u.indexOf("/_next/static/")!==-1)r();return}
if(P.test((e&&e.message)||""))r()},true);
window.addEventListener("unhandledrejection",function(e){var x=e&&e.reason;var m=(x&&(x.message||x.name))||String(x||"");if(P.test(m))r()});
})();`;
