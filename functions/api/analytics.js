import { headFromGet } from "../lib/head.js";
import { publicJson, publicR2 } from "../lib/http.js";

export const ANALYTICS_TYPES = ["frequency", "streaks", "language-trends", "summary", "days", "names"];

export async function onRequestGet({ request, env }) {
  const type = new URL(request.url).searchParams.get("type") || "summary";
  if (!ANALYTICS_TYPES.includes(type)) {
    return publicJson({ error: `Invalid type. Valid: ${ANALYTICS_TYPES.join(", ")}` }, { status: 400 });
  }

  const object = await env.ARCHIVE_BUCKET.get(`analytics/${type}.json`);
  if (!object) return publicJson({ error: "Analytics not yet computed" }, { status: 404 });
  return publicR2(object, 1800);
}

export const onRequestHead = headFromGet(onRequestGet);
