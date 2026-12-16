// Runs synchronously in <head>, before first paint. Kept out of index.html so the
// Content-Security-Policy can forbid inline scripts entirely.
// Apply saved theme before first paint (no flash).
try { var t = localStorage.getItem("theme"); if (t === "dark" || t === "light") document.documentElement.dataset.theme = t; } catch (e) {}

// Self-heal from version skew: if a stale cached module can't link against a fresh one
// (e.g. "does not provide an export named"), refetch the whole module graph past the
// HTTP cache, drop the service worker caches, and reload once.
addEventListener("error", function (e) {
  if (!/export named|module script|dynamically imported/i.test(e.message || "")) return;
  try { if (sessionStorage.getItem("snack-healed")) return; sessionStorage.setItem("snack-healed", "1"); } catch (_) { return; }
  var seen = {};
  function refresh(url) {
    if (seen[url]) return Promise.resolve();
    seen[url] = 1;
    return fetch(url, { cache: "reload" }).then(function (r) { return r.text(); }).then(function (src) {
      var deps = [], re = /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g, m;
      while ((m = re.exec(src))) deps.push(refresh(new URL(m[1], url).href));
      return Promise.all(deps);
    });
  }
  Promise.all([
    refresh(new URL("/js/main.js", location.href).href),
    fetch("/css/app.css", { cache: "reload" }),
    window.caches ? caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }) : 0,
  ]).catch(function () {}).then(function () { location.reload(); });
});
