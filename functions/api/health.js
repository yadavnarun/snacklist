import { headFromGet } from "../lib/head.js";
import { publicJson, publicR2 } from "../lib/http.js";

export async function onRequestGet({ env }) {
  const object = await env.ARCHIVE_BUCKET.get("health.json");
  if (!object) return publicJson({ status: "unknown", lastScrape: null });
  return publicR2(object, 300);
}

export const onRequestHead = headFromGet(onRequestGet);
