/* NexusAI CRM service worker.
 *
 * It does two small things and nothing else:
 *  1. Keeps the app's own static files (hashed build assets and icons) so the app starts quickly.
 *  2. Shows a friendly offline page when a page cannot be reached.
 *
 * It never stores pages, API answers, or anything that belongs to a signed-in person, so leaving a
 * shared computer cannot expose their data from a cache.
 */
const VERSION = "v1";
const STATIC_CACHE = `nexus-static-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("nexus-static-") && key !== STATIC_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page loads: always ask the network, and fall back to the offline page only if it is unreachable.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Build assets carry a content hash in their name and never change, so they are safe to keep.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/pwa-icon/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
  }
  // Everything else (API calls, data, Next's page payloads) goes straight to the network.
});
