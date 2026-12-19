// Pagina de espera: se guarda al instalar y se sirve cuando una navegacion falla
// VARIAS veces seguidas (reemplaza el "This page couldn't load" del navegador /
// la PWA). Subir la version limpia la cache vieja.
const CACHE_OFFLINE = "bybluee-offline-v2";
const PAGINA_OFFLINE = "/sin-conexion.html";
const PRECACHE = [PAGINA_OFFLINE, "/logo.png", "/manifest.json"];
// Ultimo numero REAL de chats sin leer que dijo el servidor (ver mostrarAviso).
const CACHE_ESTADO = "bybluee-estado-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_OFFLINE)
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" }))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_OFFLINE && k !== CACHE_ESTADO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Al volver a la app, el celular tarda uno o dos segundos en recuperar la red. Con
// un solo intento salia "Sin conexion" con la plataforma funcionando (18 dic 2026).
const ESPERAS_MS = [250, 500, 1000, 2000];
const SERVIDOR_REINICIANDO = [502, 503, 504];

async function navegar(request) {
  // Las rutas /api/ (volver de Google, descargas) se piden una sola vez.
  const esperas = new URL(request.url).pathname.startsWith("/api/") ? [] : ESPERAS_MS;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(request);
      if (!SERVIDOR_REINICIANDO.includes(r.status)) return r;
    } catch {
      // Sin red todavia: se intenta otra vez.
    }
    if (i >= esperas.length) break;
    await new Promise((listo) => setTimeout(listo, esperas[i]));
  }
  const cache = await caches.open(CACHE_OFFLINE);
  const espera = await cache.match(PAGINA_OFFLINE);
  return espera || new Response("Sin conexión", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Solo navegaciones (abrir/recargar una pagina). Datos, imagenes y
  // realtime siguen yendo directo a la red sin tocar la cache.
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(navegar(request));
});

// ---------------------------------------------------------------------------
// Notificaciones de mensajes nuevos. Se comportan como una app de mensajes:
// - Una notificacion por chat (mismo `tag`), y CADA mensaje nuevo vuelve a sonar y
//   vibrar (`renotify`). Antes la siguiente reemplazaba a la anterior en silencio.
// - Los mensajes seguidos del mismo chat se apilan (los ultimos tres).
// - El "(N)" del titulo y el numero del icono salen de lo REAL que calcula el
//   servidor (mensajes sin leer de ese chat y chats sin leer en total), no de
//   cuantos avisos hay en la bandeja del celular: esos se quedaban ahi para siempre
//   y contaban mensajes que ya se habian leido (el icono decia 100 con la bandeja vacia).
// - Si ya estas viendo ese chat con la app abierta, no se muestra el aviso.
// ---------------------------------------------------------------------------
const MAX_MENSAJES_APILADOS = 5;
const MENSAJES_VISIBLES = 3;

async function guardarConteo(n) {
  try {
    const cache = await caches.open(CACHE_ESTADO);
    await cache.put("/__conteo", new Response(JSON.stringify({ n })));
  } catch {
    // Sin cache: el icono usa el conteo de respaldo.
  }
}

async function leerConteo() {
  try {
    const cache = await caches.open(CACHE_ESTADO);
    const r = await cache.match("/__conteo");
    if (!r) return null;
    const j = await r.json();
    return typeof j.n === "number" ? j.n : null;
  } catch {
    return null;
  }
}

async function ponerInsignia(n) {
  const nav = self.navigator;
  if (!nav || !nav.setAppBadge) return;
  if (n > 0) await nav.setAppBadge(n);
  else if (nav.clearAppBadge) await nav.clearAppBadge();
}

// `real` es el numero que manda el servidor con cada aviso. Sin el (avisos de versiones
// anteriores) se usa el ultimo conocido, y solo si no hay ninguno, la cuenta de la bandeja.
async function actualizarInsignia(real) {
  try {
    if (typeof real === "number") {
      await guardarConteo(real);
      return await ponerInsignia(real);
    }
    const guardado = await leerConteo();
    if (guardado !== null) return await ponerInsignia(guardado);
    const pendientes = await self.registration.getNotifications();
    await ponerInsignia(pendientes.length);
  } catch {
    // La insignia es un extra: si el sistema no la admite, no pasa nada.
  }
}

async function mostrarAviso(data) {
  // Con la app abierta y a la vista en ESE chat, el mensaje ya se esta leyendo.
  // Solo cuenta el chat exacto: antes bastaba con que la direccion "contuviera" la
  // del aviso, y la prueba (que apunta a /dashboard/inbox) se descartaba siempre
  // que se pedia desde la bandeja. En Android eso la hacia desaparecer; en iPhone
  // no, porque alli el sistema no informa que la pestana esta a la vista.
  const clientes = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const chatDelAviso = data.conversationId ? `/dashboard/inbox/${data.conversationId}` : null;
  const leyendolo =
    !!chatDelAviso &&
    clientes.some((c) => {
      try {
        return c.visibilityState === "visible" && new URL(c.url).pathname === chatDelAviso;
      } catch {
        return false;
      }
    });
  if (leyendolo) {
    await actualizarInsignia(data.unreadTotal);
    return;
  }

  const tag = data.tag || data.conversationId || "crm-bybluee-message";
  const previas = await self.registration.getNotifications({ tag });
  const anteriores = (previas[0] && previas[0].data && previas[0].data.mensajes) || [];
  const legado = ((previas[0] && previas[0].data && previas[0].data.total) || 0) + 1;
  // Los mensajes sin leer de este chat, segun el servidor; si no lo manda, la cuenta de antes.
  const total = typeof data.unreadChat === "number" ? data.unreadChat : legado;
  const cuantos = Math.min(MAX_MENSAJES_APILADOS, Math.max(1, total));
  const mensajes = [...anteriores, data.body || "Tienes un nuevo mensaje"].slice(-cuantos);
  const titulo = (data.title || "CRM ByBluee") + (total > 1 ? ` (${total})` : "");

  await self.registration.showNotification(titulo, {
    body: mensajes.slice(-MENSAJES_VISIBLES).join("\n"),
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag,
    renotify: true,
    timestamp: Date.now(),
    vibrate: [200, 100, 200],
    actions: [{ action: "abrir", title: "Abrir chat" }],
    data: { url: data.url || "/dashboard/inbox", mensajes, total },
  });
  await actualizarInsignia(data.unreadTotal);
}

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data;
  try {
    data = event.data.json();
  } catch {
    data = { body: event.data.text() };
  }
  event.waitUntil(mostrarAviso(data));
});

self.addEventListener("notificationclose", (event) => {
  event.waitUntil(actualizarInsignia());
});

// Si el navegador cambia o renueva la suscripcion, se vuelve a registrar sola:
// sin esto la persona deja de recibir avisos sin enterarse.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const clave = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
        const nueva =
          event.newSubscription ||
          (clave ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave }) : null);
        if (!nueva) return;
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(nueva),
        });
      } catch {
        // Se reintenta la proxima vez que la persona abra la app.
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/dashboard/inbox";

  event.waitUntil(
    (async () => {
      await actualizarInsignia();
      // Enlace externo (el link de Meet de un aviso de cita): se abre aparte.
      if (/^https?:\/\//.test(targetUrl) && !targetUrl.startsWith(self.location.origin)) {
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
        return;
      }
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) return client.focus();
      }
      for (const client of clientList) {
        if ("focus" in client) {
          await client.focus();
          return client.navigate(targetUrl);
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })()
  );
});
