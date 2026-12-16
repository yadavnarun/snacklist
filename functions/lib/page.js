import { siteOrigin } from "./http.js";
import { DEFAULT_META } from "./page-meta.js";

/**
 * Serves the SPA shell (index.html) with page-specific <head> tags so links unfurl properly
 * and search engines index real content. Uses Cloudflare's streaming HTMLRewriter.
 */
export async function renderShell({ request, env }, meta = DEFAULT_META) {
  const origin = siteOrigin(request, env);
  const url = new URL(request.url);
  // meta.path lets a page canonicalise variants (e.g. /repo/a/b/extra -> /repo/a/b).
  const canonical = `${origin}${meta.path || url.pathname.replace(/\/+$/, "") || "/"}`;
  const shell = await env.ASSETS.fetch(new URL("/", request.url));

  const setContent = (value) => ({ element: (el) => el.setAttribute("content", value) });
  const res = new HTMLRewriter()
    .on("title", { element: (el) => el.setInnerContent(meta.title) })
    .on('meta[name="description"]', setContent(meta.description))
    .on('meta[property="og:title"]', setContent(meta.title))
    .on('meta[property="og:description"]', setContent(meta.description))
    .on('meta[property="og:url"]', setContent(canonical))
    .on('meta[property="og:image"]', setContent(`${origin}/assets/og-image.svg`))
    .on('link[rel="canonical"]', { element: (el) => el.setAttribute("href", canonical) })
    .on("head", {
      element: (el) => {
        if (meta.noindex) el.append('<meta name="robots" content="noindex">', { html: true });
      },
    })
    .transform(shell);

  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "public, max-age=300");
  return new Response(res.body, { status: 200, headers });
}
