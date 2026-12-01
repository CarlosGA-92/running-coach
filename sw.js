---
---
/* Running Coach PWA: los datos del usuario viven en localStorage, nunca en Cache Storage. */
// Jekyll sustituye esta referencia por el SHA del commit en cada publicación.
const CACHE_VERSION = '{{ site.github.build_revision }}';
const CACHE_PREFIX = 'rca-static-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const LEGACY_CACHE_NAMES = new Set(['rca-v90']);
const FILES = [
  './',
  './index.html',
  './style.css',
  './core.js',
  './app.js',
  './sync.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

const ASSET_PATHS = new Set(
  FILES.map(file => new URL(file, self.registration.scope).pathname)
);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Si falta un recurso esencial, no se activa una versión incompleta.
    await cache.addAll(FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Solo se eliminan caches antiguos de Running Coach; no se tocan otros
    // caches del mismo origen ni localStorage/IndexedDB.
    await Promise.all(names
      .filter(name => {
        const previousVersion = name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME;
        const knownLegacyVersion = LEGACY_CACHE_NAMES.has(name);
        return previousVersion || knownLegacyVersion;
      })
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('./index.html', response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(request)) ||
          (await cache.match('./index.html'));
      }
    })());
    return;
  }

  if (!ASSET_PATHS.has(url.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      // Prioriza los assets del mismo despliegue que el HTML recién servido.
      const response = await fetch(request);
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      // Offline: fallback solo a la caché de Running Coach, nunca a otra app.
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      throw error;
    }
  })());
});
