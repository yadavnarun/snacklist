const MUTATION_ALLOWED = ["/api/auth/", "/api/bookmarks", "/api/github-star", "/api/_seed"];

export async function onRequest({ request, next, env }) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method !== "GET" && request.method !== "HEAD") {
    const allowed = MUTATION_ALLOWED.some((prefix) => path.startsWith(prefix));
    if (!allowed) {
      return new Response("Method Not Allowed", { status: 405 });
    }
    if (path.startsWith("/api/_seed") && url.hostname !== "localhost") {
      return new Response("Method Not Allowed", { status: 405 });
    }
    // CSRF: browsers always send Origin on cross-site writes. SameSite=Lax cookies still
    // flow from sibling subdomains (same "site"), so reject any write from another origin.
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && origin !== (env?.SITE_URL || "").replace(/\/+$/, "")) {
      return new Response("Cross-origin request rejected", { status: 403 });
    }
  }

  const response = await next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}
