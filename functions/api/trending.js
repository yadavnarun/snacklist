import { headFromGet } from "../lib/head.js";
import { publicJson, publicR2, isValidDate, sanitizeLang } from "../lib/http.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const period = url.searchParams.get("period") || "daily";
  const lang = sanitizeLang(url.searchParams.get("lang"));
  const date = url.searchParams.get("date") || new Date().toISOString().split("T")[0];

  if (!["daily", "weekly"].includes(period)) {
    return publicJson({ error: "Invalid period. Use 'daily' or 'weekly'" }, { status: 400 });
  }
  if (!isValidDate(date)) {
    return publicJson({ error: "Invalid date format. Use YYYY-MM-DD" }, { status: 400 });
  }

  const key = `snapshots/${date}/${period}-${lang}.json`;
  const object = await env.ARCHIVE_BUCKET.get(key);
  if (!object) return publicJson({ error: "No snapshot for that date, period and language" }, { status: 404 });

  return publicR2(object, 1800);
}

export const onRequestHead = headFromGet(onRequestGet);
