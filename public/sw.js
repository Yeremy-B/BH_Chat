// BH Chat 2 Service Worker v4.0.0
const CACHE_NAME = 'bh-chat2-v4.0.0';

// Los assets precacheados se guardan sin cabecera Origin, pero el CSS/JS del HTML se pide con crossorigin.
// Con Vary: Origin esas entradas no coincidían y la primera visita sin conexión salía sin estilos.
const MATCH_OPTS = { ignoreVary: true };

function assetStem(pathname) {
  const m = pathname.match(/\/assets\/(.+?)-[A-Za-z0-9_-]{8}\.(js|css)$/);
  return m ? `${m[1]}.${m[2]}` : null;
}

async function manageAssetCache(cache, newUrl) {
  try {
    const stem = assetStem(newUrl.pathname);
    const keys = await cache.keys();

    if (stem) {
      for (const req of keys) {
        const u = new URL(req.url);
        if (u.origin === newUrl.origin && u.href !== newUrl.href && assetStem(u.pathname) === stem) {
          await cache.delete(req);
        }
      }
    }

    const assetKeys = (await cache.keys()).filter((r) => {
      const u = new URL(r.url);
      return u.origin === newUrl.origin && u.pathname.includes('/assets/');
    });
    if (assetKeys.length > 30) {
      for (const req of assetKeys.slice(0, assetKeys.length - 30)) await cache.delete(req);
    }
  } catch (err) {
    console.warn('[SW] Error gestionando caché de assets:', err);
  }
}

// Instalación: cachear archivos fundamentales del shell y assets generados
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const base = self.registration.scope;
      const baseAssets = [
        base,
        new URL('index.html', base).href,
        new URL('manifest.json', base).href,
        new URL('icon.svg', base).href
      ];

      let precacheAssets = [];
      try {
        const res = await fetch(new URL('precache-manifest.json', base).href);
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list)) {
            precacheAssets = list.map((file) => new URL(file, base).href);
          }
        }
      } catch (err) {
        console.warn('[SW] No se pudo cargar precache-manifest.json:', err);
      }

      const allToCache = Array.from(new Set([...baseAssets, ...precacheAssets]));

      await Promise.allSettled(
        allToCache.map((assetUrl) => cache.add(assetUrl).catch((err) => {
          console.warn('[SW] No se pudo pre-cachear:', assetUrl, err);
        }))
      );
    }).then(() => self.skipWaiting())
  );
});

// Activación: limpiar cachés obsoletas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => {
          console.log('[SW] Eliminando caché obsoleta:', key);
          return caches.delete(key);
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Estrategia Fetch
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  const isNavigation = event.request.mode === 'navigate' || 
    (event.request.headers.get('accept') && event.request.headers.get('accept').includes('text/html'));

  if (isNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request, MATCH_OPTS);
          if (cached) return cached;
          const base = self.registration.scope;
          const cachedIndex = await caches.match(new URL('index.html', base).href, MATCH_OPTS);
          if (cachedIndex) return cachedIndex;
          const cachedBase = await caches.match(base, MATCH_OPTS);
          if (cachedBase) return cachedBase;
          return undefined;
        })
    );
    return;
  }

  // Stale-While-Revalidate para recursos estáticos
  event.respondWith(
    caches.match(event.request, MATCH_OPTS).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then(async (networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            const cache = await caches.open(CACHE_NAME);
            if (url.pathname.includes('/assets/')) {
              await manageAssetCache(cache, url);
            }
            await cache.put(event.request, copy);
          }
          return networkResponse;
        })
        .catch(() => {});

      return cachedResponse || fetchPromise;
    })
  );
});
