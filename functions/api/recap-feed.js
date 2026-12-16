import { headFromGet } from "../lib/head.js";
import { siteOrigin } from "../lib/http.js";
import { edgeCached } from "../lib/edge-cache.js";
import { getJSON } from "../lib/data.js";
import { escapeXml } from "./feed.js";
import { summarizeWeek, compareWeeks, previousWeek } from "../../public/js/lib/recap.js";
import { isoWeek, weekRange } from "../../public/js/lib/format.js";

const WEEKS = 6;

/** Groups archived dates into ISO weeks, newest first, keeping only weeks that have ended. */
export function completedWeeks(availableDates, limit = WEEKS) {
  const latest = availableDates[0];
  if (!latest) return [];
  const weeks = new Map();
  for (const d of availableDates) {
    const w = isoWeek(d);
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w).push(d);
  }
  return [...weeks]
    .filter(([w]) => weekRange(w)[1] <= latest)
    .slice(0, limit + 1) // one extra so the oldest listed week has a comparison
    .map(([week, dates]) => ({ week, dates: dates.sort() }));
}

export function recapItem({ week, summary, diff, origin }) {
  const [mon, sun] = weekRange(week);
  const link = `${origin}/recap/${week}`;
  const li = (r, extra) => `<li><a href="${origin}/repo/${r.name}">${escapeXml(r.name)}</a> ${extra}</li>`;
  const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
  const parts = [
    `<p>${summary.all.length} repos made the daily list, gaining ${fmt(summary.gained)} stars.</p>`,
    summary.newcomers.length ? `<h3>New this week</h3><ul>${summary.newcomers.slice(0, 5).map((r) => li(r, `+${fmt(r.gained)}`)).join("")}</ul>` : "",
    `<h3>Wouldn't leave</h3><ul>${summary.sticky.slice(0, 5).map((r) => li(r, `${r.days} days`)).join("")}</ul>`,
    `<h3>Biggest days</h3><ul>${summary.peaks.slice(0, 5).map((r) => li(r, `+${fmt(r.peak)} in a day`)).join("")}</ul>`,
    diff?.dropped.length ? `<h3>Dropped off</h3><ul>${diff.dropped.slice(0, 5).map((r) => li(r, "")).join("")}</ul>` : "",
  ].join("");
  const top = summary.top ? `: ${summary.top.name} led with +${fmt(summary.top.gained)}` : "";
  return `    <item>
      <title>${escapeXml(`GitHub Trending, week of ${mon}${top}`)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${new Date(`${sun}T23:59:59Z`).toUTCString()}</pubDate>
      <description>${escapeXml(parts)}</description>
    </item>`;
}

/** GET /api/recap-feed: one RSS item per completed ISO week. */
export function onRequestGet(ctx) {
  return edgeCached(ctx, () => buildRecapFeed(ctx));
}

async function buildRecapFeed({ request, env }) {
  const origin = siteOrigin(request, env);
  const [index, names] = await Promise.all([getJSON(env, "index.json"), getJSON(env, "analytics/names.json")]);
  const weeks = completedWeeks(index?.availableDates || []);

  const firstIdx = names?.fields?.indexOf("firstSeen") ?? -1;
  const firstSeen = firstIdx >= 0 ? new Map(names.repos.map((r) => [r[0], r[firstIdx]])) : null;

  const loaded = await Promise.all(
    weeks.map(async ({ week, dates }) => {
      const snaps = await Promise.all(dates.map(async (date) => ({ date, repos: (await getJSON(env, `snapshots/${date}/daily-all.json`))?.repos || [] })));
      const [mon] = weekRange(week);
      return { week, summary: summarizeWeek(snaps, { isNew: firstSeen ? (n) => (firstSeen.get(n) || mon) >= mon : null }) };
    })
  );
  const byWeek = new Map(loaded.map((w) => [w.week, w.summary]));
  const items = loaded.slice(0, WEEKS).map(({ week, summary }) => {
    const prev = byWeek.get(previousWeek(week));
    return recapItem({ week, summary, diff: prev ? compareWeeks(summary, prev) : null, origin });
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Snacklist: GitHub Trending weekly recap</title>
    <link>${escapeXml(origin)}/recap</link>
    <description>Every week on GitHub Trending: newcomers, the repos that wouldn't leave, and the biggest days.</description>
    <language>en-us</language>
    <atom:link href="${escapeXml(origin)}/api/recap-feed" rel="self" type="application/rss+xml"/>
${items.join("\n")}
  </channel>
</rss>`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=21600",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export const onRequestHead = headFromGet(onRequestGet);
