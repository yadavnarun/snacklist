// Read-side API client with in-memory caching and in-flight request de-duplication.

const cache = new Map(); // url -> { at, promise }
const TTL = 5 * 60_000;
const MAX_ENTRIES = 150;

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
  // Bounded: Map keeps insertion order, so the first key is the oldest entry.
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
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
  names: () => getJSON("/api/analytics?type=names"),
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

/**
 * Language name -> GitHub colour. Analytics rows (frequency, history) don't carry the colour
 * that snapshot rows do; this map, built by the scraper from GitHub's own dots, fills the gap.
 */
export function languageColors() {
  return api.languageTrends().then((t) => t.colors || {}).catch(() => ({}));
}

/** Latest date that actually has a snapshot (today's scrape may not have run yet). */
export async function latestDate() {
  const meta = await api.meta();
  return meta.availableDates?.[0] || null;
}

/**
 * Every repo that ever trended, as objects keyed by NAME_FIELDS (scripts/analytics-core.js).
 * Null when the archive predates the all-time index.
 */
let namesIndex;
export function allTimeIndex() {
  if (!namesIndex) {
    namesIndex = api.names()
      .then((d) => (d.repos || []).map((row) => Object.fromEntries((d.fields || ["name", "count", "language", "lastSeen"]).map((f, i) => [f, row[i]]))))
      .catch(() => null);
  }
  return namesIndex;
}

/**
 * name -> first date seen, plus the earliest date that lookup is reliable from.
 * Uses the all-time index when present, else the 90-day frequency window.
 */
export async function firstSeenIndex() {
  const all = await allTimeIndex();
  if (all?.length && "firstSeen" in all[0]) {
    return { map: new Map(all.map((r) => [r.name, r.firstSeen])), since: null };
  }
  const freq = await frequencyIndex();
  const firsts = [...freq.values()].map((r) => r.firstSeen).sort();
  return { map: new Map([...freq.values()].map((r) => [r.name, r.firstSeen])), since: firsts[0] || null };
}
