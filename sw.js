/* aQLite · service worker
   La app abre al instante desde la copia guardada (aunque el wifi de la sala sea malo)
   y se actualiza en segundo plano para la siguiente vez. Los medios no pasan por aquí: viven en IndexedDB. */
const VERSION = 'aqlite-v0.8';
const BASE = ['./', 'index.html', 'salida.html', 'estilo.css', 'app.js', 'motor.js', 'i18n.js', 'manifest.webmanifest', 'favicon.ico',
  'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable-192.png', 'iconos/icono-maskable-512.png', 'iconos/apple-touch-icon.png', 'iconos/favicon-32.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith('http')) return;
  e.respondWith(caches.open(VERSION).then(cache => cache.match(r, { ignoreSearch: true }).then(guardada => {
    const red = fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(r, res.clone()).catch(() => {});
      return res;
    }).catch(() => guardada || cache.match('index.html'));
    if (guardada) { e.waitUntil(red.catch(() => {})); return guardada; }
    return red;
  })));
});
