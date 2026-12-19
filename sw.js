/* aQLite · service worker: guarda la app para que abra sin internet.
   Los medios no pasan por aquí: viven en IndexedDB. */
const VERSION = 'aqlite-v0.1';
const BASE = ['./', 'index.html', 'salida.html', 'estilo.css', 'app.js', 'motor.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// red primero (para recibir versiones nuevas), y la copia guardada si no hay conexión
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.url.startsWith('blob:')) return;
  e.respondWith(
    fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copia = res.clone(); caches.open(VERSION).then(c => c.put(r, copia)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('index.html')))
  );
});
