// Service worker: offline scorecard (cached pages, assets and match data) and wicket push notifications.
const CACHE = "krikbuzz-v1";
const CACHED_API = /^\/api\/(matches|history|home|leagues|seasons|calendar)\b/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/match"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

/** Network first; when offline, the last saved copy. `loose` ignores the query string (e.g. balls?since=…, match?id=…). */
async function networkFirst(request, loose) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(request)) ?? (loose ? await cache.match(request, { ignoreSearch: true }) : undefined);
    if (hit) return hit;
    throw new Error("offline and not cached");
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname === "/ws") return;
  if (url.pathname.startsWith("/api/")) {
    // Only public match data is saved; anything sent with a login token is never cached.
    if (!CACHED_API.test(url.pathname) || request.headers.has("Authorization")) return;
    event.respondWith(networkFirst(request, /\/balls$/.test(url.pathname)));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, true));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(request, false));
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
