const CACHE_NAME = 'ke-admin-shell-v2';

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/dashboard.html',
  '/css/styles.css',
  '/js/pwa.js',
  '/js/firebase-config.js',
  '/js/auth.js',
  '/js/utils.js',
  '/js/form-engine.js',
  '/js/image-upload.js',
  '/js/directories.js',
  '/js/listings.js',
  '/js/business.js',
  '/js/publish.js',
  '/js/claims.js',
  '/js/payments.js',
  '/js/wallet.js',
  '/js/bookings.js',
  '/js/reviews.js',
  '/js/workers.js',
  '/js/analytics.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png'
];

const OFFLINE_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KE Admin — Offline</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; box-sizing: border-box; }
    .card { max-width: 420px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px; box-shadow: 0 8px 24px rgba(15,23,42,0.08); text-align: center; }
    .badge { display: inline-block; background: #1e1b4b; color: #ffffff; font-weight: 800; padding: 8px 14px; border-radius: 10px; margin-bottom: 14px; }
    .banner { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 10px; padding: 12px; font-size: 14px; line-height: 1.45; margin: 14px 0; }
    button { background: #1e1b4b; color: #ffffff; border: none; border-radius: 8px; padding: 11px 18px; font-size: 14px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">KE Admin</div>
    <h1 style="margin:0 0 8px;font-size:20px;">You are currently offline</h1>
    <div class="banner">You are offline — showing saved info. Turn on mobile data or Wi-Fi to load latest updates or send orders.</div>
    <button type="button" onclick="window.location.reload()">Try Again</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('ke-admin-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isNavigationRequest(request, url) {
  if (request.mode === 'navigate') return true;
  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/html')) return true;
  return url.pathname === '/' || url.pathname.endsWith('.html');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept or cache Firebase, Cloud Functions, APIs, or cross-origin requests
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;
  if (url.pathname.startsWith('/__/') || url.pathname.startsWith('/api/')) return;

  // HTML Navigations: Network-First -> Cached Page -> App Shell -> Inline Offline Fallback
  if (isNavigationRequest(request, url)) {
    const cacheKey = url.pathname === '/' ? '/index.html' : url.pathname;
    event.respondWith(
      fetch(request)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => null);
          }
          return networkRes;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cached =
            (await cache.match(cacheKey)) ||
            (await cache.match(request)) ||
            (await cache.match('/dashboard.html')) ||
            (await cache.match('/index.html'));
          if (cached) return cached;
          return new Response(OFFLINE_FALLBACK_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Icons & Manifest: Stale-While-Revalidate
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(url.pathname);
        const networkFetch = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(url.pathname, res.clone()).catch(() => null);
            }
            return res;
          })
          .catch(() => null);
        return cached || (await networkFetch) || Response.error();
      })
    );
    return;
  }

  // Static JS & CSS: Network-First with Cached Shell Fallback
  event.respondWith(
    fetch(request)
      .then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => null);
        }
        return networkRes;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(url.pathname)) || (await cache.match(request)) || Response.error();
      })
  );
});