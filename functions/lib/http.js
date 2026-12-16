export const PUBLIC_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

export const REPO_NAME_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-31, which Date() would roll over). */
export function isValidDate(str) {
  if (typeof str !== "string" || !DATE_RE.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

export function isValidRepoName(name) {
  return typeof name === "string" && name.length <= 140 && REPO_NAME_RE.test(name);
}

/** Language slugs are lowercased GitHub language names, spaces included ("jupyter notebook"). */
export function sanitizeLang(lang) {
  return String(lang || "all").toLowerCase().replace(/[^a-z0-9\-+#. ]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) || "all";
}

/** JSON response for public, cacheable, read-only endpoints. */
export function publicJson(data, { status = 200, maxAge } = {}) {
  const headers = { ...PUBLIC_CORS, "Content-Type": "application/json" };
  if (maxAge && status < 400) headers["Cache-Control"] = `public, max-age=${maxAge}`;
  return new Response(JSON.stringify(data), { status, headers });
}

/** Stream an R2 object body as a public JSON response. */
export function publicR2(object, maxAge) {
  return new Response(object.body, {
    headers: {
      ...PUBLIC_CORS,
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${maxAge}`,
    },
  });
}

/** JSON response for per-user endpoints: never cached by shared caches. */
export function privateJson(data, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...headers },
  });
}

export const unauthorized = () => privateJson({ error: "Not authenticated" }, { status: 401 });

/** Canonical site origin: explicit SITE_URL config wins, otherwise the request's own origin. */
export function siteOrigin(request, env) {
  if (env?.SITE_URL) return env.SITE_URL.replace(/\/+$/, "");
  return new URL(request.url).origin;
}
