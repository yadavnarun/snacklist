import { headFromGet } from "../lib/head.js";
import { publicJson, isValidRepoName } from "../lib/http.js";
import { getRepoHistory } from "../lib/data.js";
import { edgeCached } from "../lib/edge-cache.js";

async function handle({ request, env }) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim();
  if (!isValidRepoName(name)) {
    return publicJson({ error: "Missing or invalid repo name. Use ?name=owner/repo" }, { status: 400 });
  }
  const repo = await getRepoHistory(env, name);
  if (!repo) return publicJson({ error: "Repo not found in trending history", name }, { status: 404 });
  return publicJson({ repo }, { maxAge: 1800 });
}

/** Same response for every visitor; served from the edge cache when warm. */
export function onRequestGet(ctx) {
  return edgeCached(ctx, () => handle(ctx));
}

export const onRequestHead = headFromGet(onRequestGet);
