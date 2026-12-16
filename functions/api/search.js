import { headFromGet } from "../lib/head.js";
import { publicJson } from "../lib/http.js";
import { getJSON } from "../lib/data.js";
import { edgeCached } from "../lib/edge-cache.js";

export const MAX_RESULTS = 50;

/** Ranks matches: exact repo name > name prefix > name contains > description/language. */
export function rankMatches(repos, q) {
  const scored = [];
  for (const r of repos) {
    const name = r.name.toLowerCase();
    const short = name.split("/")[1] || name;
    let score = 0;
    if (name === q || short === q) score = 100;
    else if (short.startsWith(q) || name.startsWith(q)) score = 60;
    else if (name.includes(q)) score = 40;
    else if (r.description?.toLowerCase().includes(q)) score = 15;
    else if (r.language?.toLowerCase() === q) score = 10;
    if (score) scored.push({ r, score: score + Math.min(r.count || 0, 30) / 10 });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.r);
}

/** Searches every repo that ever trended (names index) plus 90-day details (descriptions). */
export function onRequestGet(ctx) {
  return edgeCached(ctx, () => search(ctx));
}

async function search({ request, env }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return publicJson({ error: "Query must be at least 2 characters" }, { status: 400 });

  const [freq, names] = await Promise.all([getJSON(env, "analytics/frequency.json"), getJSON(env, "analytics/names.json")]);
  const byName = new Map();
  for (const r of freq?.repos || []) byName.set(r.name, r);
  for (const [name, count, language, lastSeen] of names?.repos || []) {
    if (!byName.has(name)) byName.set(name, { name, count, language, lastSeen });
    else byName.get(name).count = Math.max(byName.get(name).count, count);
  }

  const results = rankMatches([...byName.values()], q);
  return publicJson({ results: results.slice(0, MAX_RESULTS), query: q, total: results.length }, { maxAge: 1800 });
}

export const onRequestHead = headFromGet(onRequestGet);
