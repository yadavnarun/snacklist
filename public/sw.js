// Network-first service worker: always try for fresh code and data, fall back to the last
// good copy when offline. (Stale-while-revalidate kept serving old app code after deploys.)
const CACHE = "snacklist-v7";
const SHELL = ["/", "/css/app.css", "/js/main.js", "/manifest.json", "/assets/favicon.svg"];
const NEVER_CACHE = ["/api/auth/", "/api/bookmarks", "/api/github-star"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (NEVER_CACHE.some((p) => url.pathname.startsWith(p))) return;

  // "no-cache" revalidates with the server (cheap 304s) instead of trusting the HTTP cache,
  // so a deploy can never mix old and new modules.
  e.respondWith(
    // (Navigations can't take an init object and are never HTTP-cached anyway.)
    (req.mode === "navigate" ? fetch(req) : fetch(req, { cache: "no-cache" }))
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("/") : Response.error())))
  );
});
