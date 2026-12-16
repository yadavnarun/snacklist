// Read helpers over the R2 archive shared by API routes and server-rendered pages.

export function shardKey(name) {
  const c = String(name || "").charAt(0).toLowerCase();
  return /[a-z0-9]/.test(c) ? c : "_";
}

export async function getJSON(env, key) {
  const obj = await env.ARCHIVE_BUCKET.get(key);
  return obj ? obj.json() : null;
}

/**
 * One repo's trending history. Prefers the all-time shard (written by the scraper's analytics
 * step) and falls back to the 90-day frequency file for archives that predate it.
 */
export async function getRepoHistory(env, name) {
  const lower = name.toLowerCase();
  const shard = await getJSON(env, `analytics/history/${shardKey(name)}.json`);
  const fromShard = shard?.repos?.[lower];
  if (fromShard) return { ...fromShard, scope: "all-time" };
  const freq = await getJSON(env, "analytics/frequency.json");
  const r = (freq?.repos || []).find((x) => x.name.toLowerCase() === lower);
  return r ? { ...r, scope: "90d" } : null;
}
