// SISMNV service worker
// - Páginas (navegação): rede primeiro, cai para o index.html em cache quando offline.
// - Arquivos estáticos do próprio site (/assets, /icons, logo): cache primeiro.
// - Nada de outros domínios (Supabase, Google, Gemini) passa pelo cache.
// Troque a versão sempre que ícones/logos mudarem, para os aparelhos baixarem os novos
const CACHE = 'sismnv-v3';
const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/brand/sismnv-mark.svg', '/icons/icon-192-v2.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  const isStatic = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/');
  if (!isStatic) return;

  event.respondWith(
    caches.match(req).then((cached) =>
      cached ||
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
    )
  );
});
