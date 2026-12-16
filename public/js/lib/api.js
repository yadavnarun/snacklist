// Read-side API client with in-memory caching and in-flight request de-duplication.

const cache = new Map(); // url -> { at, promise }
const TTL = 5 * 60_000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function getJSON(url, { ttl = TTL, fresh = false } = {}) {
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.at < ttl) return hit.promise;
  const promise = fetch(url, { credentials: "same-origin" }).then(async (res) => {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, body.error || `Request failed (${res.status})`);
    return body;
  });
  cache.set(url, { at: Date.now(), promise });
  promise.catch(() => cache.delete(url));
  return promise;
}

const qs = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();

export const api = {
  meta: () => getJSON("/api/meta"),
  summary: () => getJSON("/api/analytics?type=summary"),
  frequency: () => getJSON("/api/analytics?type=frequency"),
  streaks: () => getJSON("/api/analytics?type=streaks"),
  days: () => getJSON("/api/analytics?type=days"),
  repo: (name) => getJSON(`/api/repo?${qs({ name })}`),
  languageTrends: () => getJSON("/api/analytics?type=language-trends"),
  health: () => getJSON("/api/health", { ttl: 60_000 }),
  snapshot: ({ date, period = "daily", lang = "all" }) => getJSON(`/api/trending?${qs({ date, period, lang })}`),
  search: (q) => getJSON(`/api/search?${qs({ q })}`),
};

/** Map of repo name -> frequency entry (90-day history), loaded once. */
let freqIndex;
export async function frequencyIndex() {
  if (!freqIndex) {
    freqIndex = api.frequency()
      .then((d) => new Map((d.repos || []).map((r) => [r.name, r])))
      .catch(() => new Map());
  }
  return freqIndex;
}

/** Latest date that actually has a snapshot (today's scrape may not have run yet). */
export async function latestDate() {
  const meta = await api.meta();
  return meta.availableDates?.[0] || null;
}
