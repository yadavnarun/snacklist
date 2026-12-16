// Per-colo edge cache for responses that are expensive to build (many R2 reads or big JSON
// parses) but identical for every visitor. Pages Functions responses are not cached by the
// CDN on their own, so without this every request recomputes.

/**
 * @param {{ request: Request, waitUntil?: (p: Promise<unknown>) => void }} ctx
 * @param {() => Promise<Response>} build  must return a response with a public max-age
 */
export async function edgeCached(ctx, build) {
  const cache = globalThis.caches?.default;
  if (!cache || ctx.request.method !== "GET") return build();
  const key = new Request(ctx.request.url, { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await build();
  if (res.ok && /\bpublic\b/.test(res.headers.get("Cache-Control") || "")) {
    const put = cache.put(key, res.clone()).catch(() => {});
    ctx.waitUntil ? ctx.waitUntil(put) : await put;
  }
  return res;
}
