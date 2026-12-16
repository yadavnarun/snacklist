import { headFromGet } from "../lib/head.js";
import { siteOrigin, sanitizeLang } from "../lib/http.js";
import { getJSON } from "../lib/data.js";
import { edgeCached } from "../lib/edge-cache.js";

const MAX_ITEMS = 25;

/**
 * RSS of the latest snapshot.
 *   /api/feed                         daily, all languages
 *   /api/feed?lang=rust&period=weekly any language/period combination
 */
async function handle({ request, env }) {
  const url = new URL(request.url);
  const origin = siteOrigin(request, env);
  const period = url.searchParams.get("period") === "weekly" ? "weekly" : "daily";
  const lang = sanitizeLang(url.searchParams.get("lang"));

  const index = (await getJSON(env, "index.json")) || { availableDates: [] };
  const date = index.availableDates?.[0] || null;
  const data = date ? await getJSON(env, `snapshots/${date}/${period}-${lang}.json`) : null;

  return new Response(buildFeed(data?.repos || [], { date, period, lang, origin }), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export function escapeXml(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildFeed(repos, { date, period = "daily", lang = "all", origin }) {
  const pubDate = date ? new Date(`${date}T12:00:00Z`).toUTCString() : new Date().toUTCString();
  const gainLabel = period === "weekly" ? "this week" : "today";
  const scope = `${lang === "all" ? "" : `${lang} `}${period === "weekly" ? "weekly" : "daily"}`;
  const qs = new URLSearchParams();
  if (lang !== "all") qs.set("lang", lang);
  if (period !== "daily") qs.set("period", period);
  const self = `${origin}/api/feed${qs.toString() ? `?${qs}` : ""}`;

  const items = repos
    .slice(0, MAX_ITEMS)
    .map(
      (r) => `    <item>
      <title>#${r.rank} ${escapeXml(r.name)}</title>
      <link>https://github.com/${escapeXml(r.name)}</link>
      <comments>${escapeXml(origin)}/repo/${escapeXml(r.name)}</comments>
      <guid isPermaLink="false">${escapeXml(r.name)}-${date}-${period}-${escapeXml(lang)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(r.description || "No description")} | ${escapeXml(r.language || "Unknown")} | ★ ${r.stars || 0}${r.todayStars ? ` (+${r.todayStars} ${gainLabel})` : ""}</description>
    </item>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Snacklist: GitHub Trending (${escapeXml(scope)})</title>
    <link>${escapeXml(origin)}/</link>
    <description>The ${escapeXml(scope)} GitHub Trending list, archived by Snacklist</description>
    <language>en-us</language>
    <lastBuildDate>${pubDate}</lastBuildDate>
    <atom:link href="${escapeXml(self)}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>`;
}

/** Same response for every visitor; served from the edge cache when warm. */
export function onRequestGet(ctx) {
  return edgeCached(ctx, () => handle(ctx));
}

export const onRequestHead = headFromGet(onRequestGet);
