// Path router (History API). Routes:
//   /                      today          (/?period=weekly&lang=rust&sort=gained&q=cli)
//   /archive[/YYYY-MM-DD]  archive
//   /recap[/YYYY-Www]      weekly recap
//   /insights              insights
//   /saved                 saved repos
//   /repo/owner/name       repo history
// Legacy hash URLs (#/analytics, #/bookmarks, #/repo?name=a/b, ...) are rewritten on load.

const LEGACY = { analytics: "insights", bookmarks: "saved", trending: "" };
export const PAGES = new Set(["today", "archive", "recap", "insights", "saved", "repo", "lang"]);

/** Parses a path + query string into { page, rest, params }. */
export function parsePath(pathname = location.pathname, search = location.search) {
  const params = new URLSearchParams(search);
  const parts = pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  let page = parts[0] ?? "";
  if (page in LEGACY) page = LEGACY[page];
  let rest = parts.slice(1);
  if (page === "repo" && !rest.length && params.get("name")) rest = params.get("name").split("/");
  return { page: page || "today", rest, params };
}

/** Converts a legacy "#/x/y?q" hash into a "/x/y?q" path, or null if it isn't one. */
export function legacyHashToPath(hash) {
  if (!hash || !hash.startsWith("#/")) return null;
  const [path, query = ""] = hash.slice(1).split("?");
  const { page, rest, params } = parsePath(path, query);
  if (page === "repo" && params.has("name")) params.delete("name");
  const base = page === "today" ? "/" : `/${[page, ...rest].map(encodeURIComponent).join("/")}`;
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ""}`;
}

/** True for in-app paths the router should handle without a full page load. */
export function isAppPath(pathname) {
  const first = pathname.split("/").filter(Boolean)[0] || "today";
  return PAGES.has(first) || first in LEGACY;
}

let onNavigate = () => {};
export function startRouter(handler) {
  onNavigate = handler;
  const legacy = legacyHashToPath(location.hash);
  if (legacy) history.replaceState(null, "", legacy);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  window.addEventListener("popstate", () => onNavigate({ pop: true }));
  onNavigate({ pop: true });
}

export function navigate(url, { replace = false } = {}) {
  const u = new URL(url, location.href);
  if (u.origin !== location.origin || !isAppPath(u.pathname)) {
    location.href = u.href;
    return;
  }
  const next = u.pathname + u.search;
  if (next === location.pathname + location.search && !replace) return;
  history[replace ? "replaceState" : "pushState"](null, "", next);
  onNavigate({ pop: false });
}

/** Rewrites the current query string without adding a history entry or re-routing. */
export function setQueryParams(updates) {
  const params = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(updates)) {
    if (v == null || v === "") params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  const next = `${location.pathname}${qs ? `?${qs}` : ""}`;
  if (next !== location.pathname + location.search) history.replaceState(history.state, "", next);
}

/** Intercepts clicks on in-app links so navigation doesn't reload the page. */
export function interceptLinks(root = document) {
  root.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !isAppPath(u.pathname)) return;
    e.preventDefault();
    navigate(u.pathname + u.search);
  });
}
