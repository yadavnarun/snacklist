import { withSecurityHeaders } from "./lib/security-headers.js";

// Runs for every path public/_routes.json sends to Functions: all HTML (so each page gets a
// nonce CSP) and the API. Scripts, styles and images are excluded there and get public/_headers.
export async function onRequest(ctx) {
  const res = withSecurityHeaders(await ctx.next());
  // Read endpoints answer HEAD via onRequestHead = headFromGet(onRequestGet); drop the body.
  return ctx.request.method === "HEAD" ? new Response(null, res) : res;
}
