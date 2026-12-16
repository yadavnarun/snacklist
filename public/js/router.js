// Hash router. Routes:
//   #/                      today          (#/?period=weekly&lang=rust&sort=gained&q=cli)
//   #/archive[/YYYY-MM-DD]  archive
//   #/insights              insights       (legacy: #/analytics)
//   #/saved                 saved repos    (legacy: #/bookmarks)
//   #/repo/owner/name       repo history   (legacy: #/repo?name=owner/name)

const LEGACY = { analytics: "insights", bookmarks: "saved", trending: "" };

export function parseHash(hash = location.hash) {
  const h = hash.replace(/^#\/?/, "");
  const [path, query = ""] = h.split("?");
  const params = new URLSearchParams(query);
  const parts = path.split("/").filter(Boolean).map((p) => {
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

/** Rewrites the query part of the current hash without adding a history entry or re-routing. */
export function setHashParams(updates) {
  const [path, query = ""] = location.hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  for (const [k, v] of Object.entries(updates)) {
    if (v == null || v === "") params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  const next = `#${path || "/"}${qs ? `?${qs}` : ""}`;
  if (next !== location.hash) history.replaceState(history.state, "", next);
}
