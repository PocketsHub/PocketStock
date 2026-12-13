// PocketStock service worker: makes the dashboard installable and lets it open without a network.
// It only touches the dashboard's own files (its scope, "/_/"): API calls and uploaded files always go
// to the server untouched, so nothing here can serve old stock or sales data.
const CACHE = "ps-shell-v1";
const scopeURL = new URL(self.registration.scope);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll([scopeURL.href, new URL("extensions/pocketstock/manifest.json", scopeURL).href]))
      .catch(() => { /* offline during install: the cache fills on first use */ })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ps-shell-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// network first (always the newest UI when online), the cached copy only when the network fails
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scopeURL.origin || !url.pathname.startsWith(scopeURL.pathname)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? scopeURL.href : req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req.mode === "navigate" ? scopeURL.href : req);
        return cached || Response.error();
      }),
  );
});
