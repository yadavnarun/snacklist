import { headFromGet } from "../lib/head.js";
import { publicJson, isValidDate, sanitizeLang } from "../lib/http.js";
import { edgeCached } from "../lib/edge-cache.js";

export const MAX_DATE_RANGE_DAYS = 90;

export function getDateRange(from, to) {
  const dates = [];
  const current = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (current <= end) {
    dates.push(current.toISOString().split("T")[0]);
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

async function handle({ request, env }) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const period = url.searchParams.get("period") || "daily";
  const lang = sanitizeLang(url.searchParams.get("lang"));

  if (!from || !to) {
    return publicJson({ error: "Missing 'from' and 'to' query params (YYYY-MM-DD)" }, { status: 400 });
  }
  if (!isValidDate(from) || !isValidDate(to)) {
    return publicJson({ error: "Invalid date format. Use YYYY-MM-DD" }, { status: 400 });
  }
  if (!["daily", "weekly"].includes(period)) {
    return publicJson({ error: "Invalid period. Use 'daily' or 'weekly'" }, { status: 400 });
  }

  const dates = getDateRange(from, to);
  if (dates.length > MAX_DATE_RANGE_DAYS) {
    return publicJson({ error: `Date range too large. Max ${MAX_DATE_RANGE_DAYS} days.` }, { status: 400 });
  }

  const objects = await Promise.all(
    dates.map((date) => env.ARCHIVE_BUCKET.get(`snapshots/${date}/${period}-${lang}.json`))
  );
  const snapshots = await Promise.all(objects.filter(Boolean).map((o) => o.json()));

  return publicJson({ from, to, period, lang, count: snapshots.length, snapshots }, { maxAge: 3600 });
}

/** Same response for every visitor; served from the edge cache when warm. */
export function onRequestGet(ctx) {
  return edgeCached(ctx, () => handle(ctx));
}

export const onRequestHead = headFromGet(onRequestGet);
