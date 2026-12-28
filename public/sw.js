/* Service worker del Estado Paniense (PWA).
 * - Las páginas se piden primero a la red; sin conexión se sirve la última copia.
 * - Los archivos de /assets (con hash) se guardan para siempre.
 * - Algunos datos de la Carpeta se guardan para verlos sin conexión; se borran al cerrar sesión.
 * - Recibe las notificaciones push y abre la página indicada al pulsarlas.
 */
const VERSION = 'v8';
const ESTATICOS = `estado-estaticos-${VERSION}`;
const PAGINAS = `estado-paginas-${VERSION}`;
const DATOS = `estado-datos-${VERSION}`;
const APP_CONCHA = '/__carpeta-app';
const esRutaApp = p => p === '/app' || p.startsWith('/app/');
const PRECARGA = ['/offline.html', '/pwa/icon-192.png', '/pwa/badge-96.png', '/logo.png', '/manifest.webmanifest',
  '/CONSORCIO/consorcio-128.png', '/app/icon-192.png', '/app/aire-marca.svg', '/app/aire-estado.svg', '/app/apple-touch-icon.png', '/app.webmanifest'];
const API_OFFLINE = [
  '/api/me', '/api/citizen/resumen', '/api/citizen/bandeja', '/api/citizen/profile',
  '/api/citizen/progress', '/api/citizen/tramites', '/api/citizen/historial', '/api/citizen/theme',
  '/api/transporte/tarjeta', '/api/citizen/economy', '/api/citizen/notificaciones-oficiales', '/api/registro/expedientes', '/api/electoral/procesos-abiertos',
  '/api/citizen/aire/carnet', '/api/citizen/aire/fotos',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(ESTATICOS);
    await cache.addAll(PRECARGA);
    // Archivos de la app y de la Carpeta (los genera vite.config.ts al compilar).
    try {
      const lista = await (await fetch('/precarga-pwa.json', { cache: 'no-store' })).json();
      await cache.addAll(lista.filter(f => typeof f === 'string' && f.startsWith('/assets/')));
    } catch (e) { /* sin lista: se guardan según se visitan */ }
    // Página de la app para abrir sin conexión desde el icono.
    try { const r = await fetch('/carpeta'); if (r.ok) await (await caches.open(PAGINAS)).put('/__app', r); } catch (e) { /* nada */ }
    try { const r = await fetch('/cartera'); if (r.ok) await (await caches.open(PAGINAS)).put('/cartera', r); } catch (e) { /* nada */ }
    // Concha de la app «Carpeta Paniense» (/app/...), separada de la de la web.
    try { const r = await fetch('/app/'); if (r.ok) await (await caches.open(PAGINAS)).put(APP_CONCHA, r); } catch (e) { /* nada */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const vigentes = new Set([ESTATICOS, PAGINAS, DATOS]);
    for (const nombre of await caches.keys()) if (!vigentes.has(nombre)) await caches.delete(nombre);
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'saltar-espera') self.skipWaiting();
  if (event.data === 'borrar-datos') event.waitUntil(caches.delete(DATOS));
});

async function redPrimero(request, cacheName, { preload } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const respuesta = (preload && await preload) || await fetch(request);
    if (respuesta.ok && respuesta.type === 'basic') cache.put(request, respuesta.clone());
    return respuesta;
  } catch (e) {
    const guardada = await cache.match(request, { ignoreSearch: cacheName === PAGINAS });
    if (guardada) return guardada;
    throw e;
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Cerrar sesión: no dejar datos personales guardados en el dispositivo.
  if (url.pathname === '/auth/logout') {
    event.waitUntil(caches.delete(DATOS));
    return;
  }
  if (url.pathname.startsWith('/auth/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const respuesta = await redPrimero(request, PAGINAS, { preload: event.preloadResponse });
        // Guardamos también la página como "concha" genérica: una para la web y otra para la app.
        if (respuesta.ok) (await caches.open(PAGINAS)).put(esRutaApp(url.pathname) ? APP_CONCHA : '/__app', respuesta.clone());
        return respuesta;
      } catch {
        const cache = await caches.open(PAGINAS);
        // caches.match busca en todas: así /offline.html (en ESTATICOS) se sirve tal cual
        // y no la concha de la web, que volvería a mandar a /offline.html sin fin.
        return (await caches.match(request, { ignoreSearch: true }))
          || (await cache.match(esRutaApp(url.pathname) ? APP_CONCHA : '/__app'))
          || (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    if (API_OFFLINE.includes(url.pathname)) {
      event.respondWith(redPrimero(request, DATOS).catch(() => new Response(
        JSON.stringify({ error: 'Sin conexión.' }), { status: 503, headers: { 'Content-Type': 'application/json' } })));
    }
    return;
  }

  // Archivos con hash de Vite: nunca cambian.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.open(ESTATICOS).then(async cache => {
      const guardada = await cache.match(request);
      if (guardada) return guardada;
      const respuesta = await fetch(request);
      if (respuesta.ok) cache.put(request, respuesta.clone());
      return respuesta;
    }));
    return;
  }

  // Imágenes y fuentes propias: se muestran al instante y se actualizan detrás.
  if (/\.(png|jpe?g|webp|svg|gif|ico|woff2?|otf|ttf)$/i.test(url.pathname)) {
    event.respondWith(caches.open(ESTATICOS).then(async cache => {
      const guardada = await cache.match(request);
      const red = fetch(request).then(r => { if (r.ok) cache.put(request, r.clone()); return r; }).catch(() => guardada);
      return guardada || red;
    }));
  }
});

// ── Notificaciones push ────────────────────────────────────────────────────
self.addEventListener('push', event => {
  let datos = {};
  try { datos = event.data ? event.data.json() : {}; } catch { datos = { body: event.data && event.data.text() }; }
  const titulo = datos.title || 'Estado Paniense';
  event.waitUntil(self.registration.showNotification(titulo, {
    body: datos.body || '',
    icon: typeof datos.icon === 'string' && datos.icon.startsWith('/') ? datos.icon : '/pwa/icon-192.png',
    badge: '/pwa/badge-96.png',
    tag: datos.tag || undefined,
    renotify: !!(datos.tag && datos.renotify),
    lang: 'es',
    data: { url: typeof datos.url === 'string' && datos.url.startsWith('/') ? datos.url : '/carpeta?tab=bandeja' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || '/carpeta', self.location.origin).href;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) {
      if (new URL(v.url).origin === self.location.origin && 'focus' in v) {
        await v.focus();
        if ('navigate' in v) return v.navigate(destino);
        return;
      }
    }
    return self.clients.openWindow(destino);
  })());
});
