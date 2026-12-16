import { publicJson, publicR2 } from "../lib/http.js";

export async function onRequestGet({ env }) {
  const object = await env.ARCHIVE_BUCKET.get("index.json");
  if (!object) return publicJson({ lastUpdated: null, availableDates: [], languages: [] });
  return publicR2(object, 600);
}
