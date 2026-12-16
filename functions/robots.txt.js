import { headFromGet } from "./lib/head.js";
import { siteOrigin } from "./lib/http.js";

export function onRequestGet({ request, env }) {
  const body = `User-agent: *\nAllow: /\nDisallow: /api/auth/\nDisallow: /saved\n\nSitemap: ${siteOrigin(request, env)}/sitemap.xml\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}

export const onRequestHead = headFromGet(onRequestGet);
