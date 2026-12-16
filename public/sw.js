// Network-first service worker: always try for fresh code and data, fall back to the last
// good copy when offline. (Stale-while-revalidate kept serving old app code after deploys.)
const CACHE = "snacklist-v9";
const SHELL = ["/", "/css/app.css", "/js/boot.js", "/js/main.js", "/manifest.json", "/assets/favicon.svg"];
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

// Not worth keeping offline: unbounded key spaces (every query / badge) and per-page HTML
// (every page is the same shell; offline navigations fall back to "/").
const DONT_STORE = ["/api/search", "/badge/", "/api/recap-feed", "/api/feed"];
const MAX_ENTRIES = 120;
const NETWORK_TIMEOUT_MS = 4000;

async function store(req, res) {
  const cache = await caches.open(CACHE);
  await cache.put(req, res);
  const keys = await cache.keys();
  // Oldest first; never evict the app shell.
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) {
    if (!SHELL.includes(new URL(k.url).pathname)) await cache.delete(k);
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (NEVER_CACHE.some((p) => url.pathname.startsWith(p))) return;

  const navigate = req.mode === "navigate";
  const storable = !DONT_STORE.some((p) => url.pathname.startsWith(p)) && (!navigate || url.pathname === "/");
  const fallback = () => caches.match(req).then((hit) => hit || (navigate ? caches.match("/") : undefined));

  e.respondWith((async () => {
    // "no-cache" revalidates with the server (cheap 304s) instead of trusting the HTTP cache,
    // so a deploy can never mix old and new modules. (Navigations can't take an init object.)
    const network = (navigate ? fetch(req) : fetch(req, { cache: "no-cache" })).then((res) => {
      if (res.ok && storable) e.waitUntil(store(req, res.clone()).catch(() => {}));
      return res;
    });
    // On a stalled connection, answer from cache after a few seconds if we can.
    const timeout = new Promise((resolve) => setTimeout(() => fallback().then((hit) => hit && resolve(hit)), NETWORK_TIMEOUT_MS));
    try {
      return await Promise.race([network, timeout]);
    } catch {
      return (await fallback()) || Response.error();
    }
  })());
});
