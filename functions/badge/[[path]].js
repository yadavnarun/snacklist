import { isValidRepoName } from "../lib/http.js";
import { getRepoHistory } from "../lib/data.js";
import { badgeMessage, renderBadge } from "../lib/badge.js";

/** GET /badge/:owner/:repo.svg -> "snacklist | trended 12 days · peak #1" */
export async function onRequestGet({ params, env }) {
  const parts = params.path || [];
  const name = parts.join("/").replace(/\.svg$/i, "");
  const headers = {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    // README images are proxied/cached by GitHub's camo; keep ours fresh-ish.
    "Cache-Control": "public, max-age=3600, s-maxage=21600",
  };
  if (!isValidRepoName(name)) {
    return new Response(renderBadge("snacklist", { text: "invalid repo", color: "#8a7f78" }), { status: 400, headers });
  }
  const repo = await getRepoHistory(env, name);
  return new Response(renderBadge("snacklist", badgeMessage(repo)), { headers });
}
