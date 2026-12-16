import { publicJson } from "../lib/http.js";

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

export async function onRequestGet({ request, env }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return publicJson({ error: "Query must be at least 2 characters" }, { status: 400 });

  const frequency = await env.ARCHIVE_BUCKET.get("analytics/frequency.json");
  if (!frequency) return publicJson({ results: [], query: q, total: 0 });

  const data = await frequency.json();
  const results = rankMatches(data.repos || [], q);
  return publicJson({ results: results.slice(0, MAX_RESULTS), query: q, total: results.length }, { maxAge: 1800 });
}
