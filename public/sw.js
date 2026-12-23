const CACHE_VERSION = 'nova-ai-shell-v2';
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.json',
  '/icon.svg',
  '/favicon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

// Never cache API calls, auth endpoints, Vite dev modules, or sensitive dynamic responses.
function isSensitiveOrDevRequest(url) {
  const path = url.pathname;
  if (path.startsWith('/api/')) return true;
  if (path.startsWith('/__/auth/')) return true;
  // Never intercept or cache Vite development modules or raw source files
  if (
    path.startsWith('/src/') ||
    path.startsWith('/@vite/') ||
    path.startsWith('/@fs/') ||
    path.startsWith('/@react-refresh') ||
    path.startsWith('/node_modules/') ||
    /\.(tsx|ts|jsx|mjs)$/i.test(path) ||
    url.searchParams.has('t') ||
    url.searchParams.has('v') ||
    url.searchParams.has('import')
  ) {
    return true;
  }
  if (url.hostname.includes('googleapis.com') && !url.hostname.includes('fonts.googleapis.com')) {
    return true;
  }
  if (url.hostname.includes('firebaseapp.com') || url.hostname.includes('firestore.googleapis.com')) {
    return true;
  }
  if (url.hostname.includes('identitytoolkit') || url.hostname.includes('securetoken')) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => undefined)
        )
      );
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (cacheNames) => {
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_VERSION)
          .map((name) => caches.delete(name))
      );
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly skip auth headers, API calls, Vite dev modules, and cross-origin private data
  if (request.headers.has('authorization') || isSensitiveOrDevRequest(url)) {
    return;
  }

  // Navigation requests: network first with offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && url.origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match('/index.html');
          if (cachedShell) return cachedShell;
          const offlinePage = await caches.match(OFFLINE_URL);
          return offlinePage || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        })
    );
    return;
  }

  // Same-origin built assets & fonts: NETWORK FIRST so updates appear immediately
  if (
    url.origin === self.location.origin ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && (response.type === 'basic' || response.type === 'cors')) {
            const cacheControl = response.headers.get('cache-control') || '';
            if (!cacheControl.includes('no-store') && !cacheControl.includes('private')) {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => undefined);
            }
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});
