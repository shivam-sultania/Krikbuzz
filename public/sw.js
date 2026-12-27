// Service worker: offline scorecard (cached pages, assets and match data) and wicket push notifications.
// Separate, size-capped caches so storage never grows without limit; bump VERSION to drop everything.
const VERSION = "v2";
const CACHES = { pages: `kb-pages-${VERSION}`, api: `kb-api-${VERSION}`, assets: `kb-assets-${VERSION}` };
const LIMITS = { [CACHES.pages]: 30, [CACHES.api]: 80, [CACHES.assets]: 250 };
const CACHED_API = /^\/api\/(matches|history|home|leagues|seasons|calendar)\b/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHES.pages).then((c) => c.addAll(["/", "/match"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const keep = new Set(Object.values(CACHES));
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

/** Deletes the oldest entries beyond the cache's limit. */
async function trim(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - LIMITS[name]))) await cache.delete(k);
}

/** Network first, saving successful responses under `key`; offline, the saved copy (or `fallback`). */
async function networkFirst(request, cacheName, key = request, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) {
      await cache.put(key, res.clone());
      trim(cacheName);
    }
    return res;
  } catch {
    const hit = (await cache.match(key)) ?? (fallback ? await cache.match(fallback) : undefined);
    if (hit) return hit;
    throw new Error("offline and not cached");
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHES.assets);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    trim(CACHES.assets);
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname === "/ws") return;
  if (url.pathname.startsWith("/api/")) {
    // Only public match data is saved; anything sent with a login token is never cached.
    if (!CACHED_API.test(url.pathname) || request.headers.has("Authorization")) return;
    // Balls are saved once per match (the latest response), whatever `since` was asked for.
    const key = /\/balls$/.test(url.pathname) ? url.origin + url.pathname : request;
    event.respondWith(networkFirst(request, CACHES.api, key));
  } else if (request.mode === "navigate") {
    // Static pages don't depend on the query string; offline, an unvisited page falls back to the home page.
    event.respondWith(networkFirst(request, CACHES.pages, url.origin + url.pathname, url.origin + "/"));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(request, CACHES.assets));
  }
});

self.addEventListener("push", (event) => {
  let data = { title: "Krikbuzz Live", body: "", url: "/" };
  try { data = { ...data, ...event.data.json() }; } catch { /* not JSON */ }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "wicket",
      renotify: true,
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname === new URL(url, location.origin).pathname);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
