import { headFromGet } from "../lib/head.js";
import { renderShell } from "../lib/page.js";
import { langMeta } from "../lib/page-meta.js";
import { getJSON } from "../lib/data.js";
import { langFromPath, langLabel } from "../../public/js/lib/format.js";

export async function onRequestGet(ctx) {
  const segment = (ctx.params.path || [])[0];
  if (!segment) return renderShell(ctx, langMeta(null));
  const [index, names, trends] = await Promise.all([
    getJSON(ctx.env, "index.json"),
    getJSON(ctx.env, "analytics/names.json"),
    getJSON(ctx.env, "analytics/language-trends.json"),
  ]);
  const slug = langFromPath(segment, index?.languages || []);
  if (!slug) return renderShell(ctx, { ...langMeta(null), noindex: true });

  const langIdx = names?.fields?.indexOf("language") ?? 2;
  const rows = (names?.repos || []).filter((r) => (r[langIdx] || "").toLowerCase() === slug);
  // GitHub's spelling ("C#", "Jupyter Notebook"): all-time index, else the 90-day trends, else the slug.
  const display = rows[0]?.[langIdx] || Object.keys(trends?.trends || {}).find((l) => l.toLowerCase() === slug) || langLabel(slug);
  // names.json is sorted by days on trending, so the first match leads.
  return renderShell(ctx, langMeta(display, { repos: rows.length, leader: rows[0]?.[0] || null, leaderDays: rows[0]?.[1] || 0 }));
}

export const onRequestHead = headFromGet(onRequestGet);
