import { headFromGet } from "../lib/head.js";
import { renderShell } from "../lib/page.js";
import { dayMeta } from "../lib/page-meta.js";
import { getJSON } from "../lib/data.js";
import { isValidDate } from "../lib/http.js";

export async function onRequestGet(ctx) {
  const requested = (ctx.params.path || [])[0];
  const index = await getJSON(ctx.env, "index.json").catch(() => null);
  const dates = index?.availableDates || [];
  const date = requested ?? dates[0];
  if (!date) return renderShell(ctx);
  // Only real, archived days are indexable; anything else is a soft 404 for search engines.
  if (!isValidDate(date) || !dates.includes(date)) {
    return renderShell(ctx, { title: "No snapshot for that day · Snacklist", description: "This day isn't in the archive.", noindex: true });
  }
  const days = await getJSON(ctx.env, "analytics/days.json").catch(() => null);
  return renderShell(ctx, dayMeta(date, days?.days?.[date]));
}

export const onRequestHead = headFromGet(onRequestGet);
