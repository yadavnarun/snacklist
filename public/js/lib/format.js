// Pure formatting + data helpers. No DOM access: imported by node tests too.

export function formatNum(n) {
  n = Number(n) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1).replace(/\.0$/, "")}k`;
  return String(Math.round(n));
}

export function formatFull(n) {
  return (Number(n) || 0).toLocaleString("en-US");
}

export function plural(n, one, many = `${one}s`) {
  return `${formatFull(n)} ${n === 1 ? one : many}`;
}

/** "2026-12-16" -> Date at UTC midnight. */
export function parseDay(day) {
  return new Date(`${day}T00:00:00Z`);
}

export function todayUTC(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function addDays(day, n) {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86_400_000);
}

export function formatDay(day, opts = { month: "short", day: "numeric", year: "numeric" }) {
  if (!day) return "";
  return parseDay(day).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

export function formatDayLong(day) {
  return formatDay(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

/** Human relative day label: Today / Yesterday / Mon, Dec 14 */
export function relativeDay(day, now = new Date()) {
  const diff = daysBetween(day, todayUTC(now));
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff > 1 && diff < 7) return formatDay(day, { weekday: "long" });
  return formatDay(day);
}

export function timeAgo(iso, now = Date.now()) {
  if (!iso) return "never";
  const secs = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : formatDay(iso.slice(0, 10));
}

export function sanitizeColor(color) {
  return typeof color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : null;
}

/** Turns a language slug from the index ("c++", "jupyter-notebook") into a label. */
const LANG_LABELS = {
  "c++": "C++", "c#": "C#", "f#": "F#", javascript: "JavaScript", typescript: "TypeScript",
  html: "HTML", css: "CSS", php: "PHP", scss: "SCSS", "objective-c": "Objective-C",
  "jupyter-notebook": "Jupyter Notebook", powershell: "PowerShell", coffeescript: "CoffeeScript",
  matlab: "MATLAB", ocaml: "OCaml", vue: "Vue", sql: "SQL", plpgsql: "PLpgSQL",
};
export function langLabel(slug) {
  if (!slug) return "";
  const s = slug.toLowerCase();
  return LANG_LABELS[s] || s.split(/[-\s]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** API/archive slug for a language: the lowercased GitHub name ("Jupyter Notebook" -> "jupyter notebook"). */
export function langSlug(name) {
  return String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Readable path segment for /lang/ pages ("jupyter notebook" -> "jupyter-notebook"). Unencoded. */
export function langPath(name) {
  return langSlug(name).replace(/ /g, "-");
}

/** Href for a language page, safely encoded ("c#" -> "/lang/c%23", not a #fragment). */
export function langHref(name) {
  return `/lang/${encodeURIComponent(langPath(name))}`;
}

/**
 * Resolves a /lang/ path segment back to an archive slug from the known list.
 * Accepts raw or already-decoded segments; malformed escapes never throw.
 */
export function langFromPath(segment, languages) {
  let s = String(segment || "");
  try {
    s = decodeURIComponent(s);
  } catch {
    /* already decoded, or malformed: compare as-is */
  }
  const want = langPath(s);
  return (languages || []).find((l) => langPath(l) === want) || null;
}

export const SORTS = {
  rank: { label: "Rank", fn: (a, b) => a.rank - b.rank },
  gained: { label: "Stars gained", fn: (a, b) => (b.todayStars || 0) - (a.todayStars || 0) },
  stars: { label: "Total stars", fn: (a, b) => (b.stars || 0) - (a.stars || 0) },
  forks: { label: "Forks", fn: (a, b) => (b.forks || 0) - (a.forks || 0) },
  name: { label: "Name", fn: (a, b) => a.name.localeCompare(b.name) },
};

export function sortRepos(repos, key) {
  return [...repos].sort((SORTS[key] || SORTS.rank).fn);
}

/** Case-insensitive match on name, description and language. All terms must match. */
export function filterRepos(repos, query) {
  const terms = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return repos;
  return repos.filter((r) => {
    const hay = `${r.name} ${r.description || ""} ${r.language || ""}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Language breakdown of a snapshot, largest first: [{ language, color, count, share }] */
export function languageBreakdown(repos) {
  const map = new Map();
  for (const r of repos) {
    const key = r.language || "Other";
    const e = map.get(key) || { language: key, color: sanitizeColor(r.languageColor), count: 0, stars: 0 };
    e.count++;
    e.stars += r.todayStars || 0;
    map.set(key, e);
  }
  const total = repos.length || 1;
  return [...map.values()]
    .map((e) => ({ ...e, share: e.count / total }))
    .sort((a, b) => b.count - a.count || b.stars - a.stars);
}

export function summarize(repos) {
  const gained = repos.reduce((s, r) => s + (r.todayStars || 0), 0);
  const top = [...repos].sort((a, b) => (b.todayStars || 0) - (a.todayStars || 0))[0] || null;
  return { count: repos.length, gained, top, languages: languageBreakdown(repos) };
}

export function toCSV(repos) {
  const cols = ["rank", "name", "url", "language", "stars", "forks", "todayStars", "description"];
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    // Leading =,+,-,@ would be interpreted as formulas by spreadsheet apps.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.join(","), ...repos.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

/** Builds the 7-row week grid for a calendar heatmap. Returns weeks[] of 7 cells (null = padding). */
export function calendarWeeks(endDay, nDays) {
  const start = addDays(endDay, -(nDays - 1));
  const lead = parseDay(start).getUTCDay(); // 0 = Sunday
  const cells = Array(lead).fill(null);
  for (let i = 0; i < nDays; i++) cells.push(addDays(start, i));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** ISO-8601 week id ("2026-W50") of a YYYY-MM-DD day. Weeks start Monday. */
export function isoWeek(day) {
  const d = parseDay(day);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** [monday, sunday] of an ISO week id, or null if malformed. */
export function weekRange(id) {
  const m = /^(\d{4})-W(\d{2})$/.exec(id || "");
  if (!m) return null;
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
  const mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (Number(m[2]) - 1) * 7);
  const start = mon.toISOString().slice(0, 10);
  return [start, addDays(start, 6)];
}

/** Activity level 0-4 for calendar shading, from quantiles of all values. */
export function levels(values) {
  const sorted = [...values].filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  return (v) => (!v ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : 4);
}
