// The app clears caches starting with "dinner-table-data" on sign-in and sign-out (src/lib/offline.ts).
const DATA_CACHE = "dinner-table-data-v2";
const STATIC_CACHE = "dinner-table-static-v2";

self.addEventListener("install", () => self.skipWaiting());

// Clean up old caches on activate
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== DATA_CACHE && k !== STATIC_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Network-first: use the network, fall back to the last saved copy when offline
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Sign-in requests always need the network; the session itself is saved so pages work offline
  if (url.pathname.startsWith("/api/auth/") && url.pathname !== "/api/auth/session") return;

  const cacheName = url.pathname.startsWith("/_next/static/") ? STATIC_CACHE : DATA_CACHE;

  event.respondWith(
    fetch(request)
      .then((response) => {
        // Skip errors, and redirects such as a signed-out visit being sent to the landing page
        if (response.ok && !response.redirected) {
          const clone = response.clone();
          event.waitUntil(caches.open(cacheName).then((cache) => cache.put(request, clone)));
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) ?? Response.error())
  );
});
