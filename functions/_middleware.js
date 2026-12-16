import { withSecurityHeaders } from "./lib/security-headers.js";

// Only runs for paths listed in public/_routes.json (Function routes); static files are
// served without invoking Functions and get the same headers from public/_headers.
export async function onRequest(ctx) {
  return withSecurityHeaders(await ctx.next());
}
