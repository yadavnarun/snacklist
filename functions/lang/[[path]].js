import { renderShell } from "../lib/page.js";
import { langMeta } from "../lib/page-meta.js";
import { getJSON } from "../lib/data.js";
import { langFromPath } from "../../public/js/lib/format.js";

export async function onRequestGet(ctx) {
  const segment = (ctx.params.path || [])[0];
  if (!segment) return renderShell(ctx, langMeta(null));
  const [index, names] = await Promise.all([getJSON(ctx.env, "index.json"), getJSON(ctx.env, "analytics/names.json")]);
  const slug = langFromPath(segment, index?.languages || []);
  if (!slug) return renderShell(ctx, { ...langMeta(null), noindex: true });

  const langIdx = names?.fields?.indexOf("language") ?? 2;
  const rows = (names?.repos || []).filter((r) => (r[langIdx] || "").toLowerCase() === slug);
  const display = rows[0]?.[langIdx] || slug;
  // names.json is sorted by days on trending, so the first match leads.
  return renderShell(ctx, langMeta(display, { repos: rows.length, leader: rows[0]?.[0] || null, leaderDays: rows[0]?.[1] || 0 }));
}
