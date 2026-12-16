import { siteOrigin } from "../lib/http.js";

export async function onRequestGet({ request, env }) {
  const origin = siteOrigin(request, env);
  const indexObj = await env.ARCHIVE_BUCKET.get("index.json");
  const index = indexObj ? await indexObj.json() : { availableDates: [] };
  const latestDate = index.availableDates?.[0];

  if (!latestDate) {
    return new Response(buildFeed([], null, origin), {
      headers: feedHeaders(),
    });
  }

  const key = `snapshots/${latestDate}/daily-all.json`;
  const obj = await env.ARCHIVE_BUCKET.get(key);
  const data = obj ? await obj.json() : { repos: [] };

  return new Response(buildFeed(data.repos || [], latestDate, origin), {
    headers: feedHeaders(),
  });
}

function feedHeaders() {
  return {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
    "Access-Control-Allow-Origin": "*",
  };
}

function escapeXml(s) {
  if (!s) return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildFeed(repos, date, origin) {
  const pubDate = date ? new Date(date + "T12:00:00Z").toUTCString() : new Date().toUTCString();
  const items = repos
    .slice(0, 25)
    .map(
      (r) => `    <item>
      <title>#${r.rank} ${escapeXml(r.name)}</title>
      <link>https://github.com/${escapeXml(r.name)}</link>
      <comments>${escapeXml(origin)}/#/repo/${escapeXml(r.name)}</comments>
      <guid isPermaLink="false">${escapeXml(r.name)}-${date}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(r.description || "No description")} | ${escapeXml(r.language || "Unknown")} | ★ ${r.stars || 0}${r.todayStars ? ` (+${r.todayStars} today)` : ""}</description>
    </item>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Snacklist — GitHub Trending</title>
    <link>${escapeXml(origin)}/</link>
    <description>Daily GitHub trending repositories archive</description>
    <language>en-us</language>
    <lastBuildDate>${pubDate}</lastBuildDate>
    <atom:link href="${escapeXml(origin)}/api/feed" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>`;
}
