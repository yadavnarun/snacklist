import { renderShell } from "../lib/page.js";
import { dayMeta } from "../lib/page-meta.js";
import { getJSON } from "../lib/data.js";
import { isValidDate } from "../lib/http.js";

export async function onRequestGet(ctx) {
  let date = (ctx.params.path || [])[0];
  if (!isValidDate(date)) {
    const index = await getJSON(ctx.env, "index.json").catch(() => null);
    date = index?.availableDates?.[0];
    if (!date) return renderShell(ctx);
  }
  const days = await getJSON(ctx.env, "analytics/days.json").catch(() => null);
  return renderShell(ctx, dayMeta(date, days?.days?.[date]));
}
