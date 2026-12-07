// Service worker: keeps the app and the saved satellite tiles available offline.
const APP = "lagune-app-v1", TILES = "lagune-tiles-v1";
const SHELL = ["./", "index.html", "manifest.webmanifest",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const url = e.request.url;
  if (e.request.method !== "GET") return;
  if (url.includes("arcgisonline.com")) {
    // Tiles: cache first, then network (and keep what we fetch)
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(url);
      if (hit) return hit;
      try { const r = await fetch(url, { mode: "cors" }); if (r.ok) c.put(url, r.clone()); return r; }
      catch (err) { return new Response("", { status: 504 }); }
    }));
    return;
  }
  // App files: network first, fall back to cache when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && (url.startsWith(self.location.origin) || url.includes("cdnjs"))) {
      const copy = r.clone(); caches.open(APP).then(c => c.put(e.request, copy));
    }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
});

self.addEventListener("message", e => {
  if (!e.data || e.data.type !== "cache") return;
  const port = e.ports[0], urls = e.data.urls;
  e.waitUntil((async () => {
    const c = await caches.open(TILES);
    let n = 0, ok = 0, fail = 0;
    const queue = urls.slice();
    async function worker() {
      while (queue.length) {
        const u = queue.shift();
        try {
          if (!(await c.match(u))) { const r = await fetch(u, { mode: "cors" }); if (!r.ok) throw 0; await c.put(u, r); }
          ok++;
        } catch (err) { fail++; }
        n++; if (n % 25 === 0) port.postMessage({ n });
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    port.postMessage({ done: true, ok, fail });
  })());
});
