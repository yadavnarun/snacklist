import { siteOrigin } from "./lib/http.js";
import { getJSON } from "./lib/data.js";
import { langPath } from "../public/js/lib/format.js";

const MAX_URLS = 45000; // sitemap protocol limit is 50k

export async function onRequestGet({ request, env }) {
  const origin = siteOrigin(request, env);
  const [index, names] = await Promise.all([getJSON(env, "index.json"), getJSON(env, "analytics/names.json")]);
  const latest = index?.availableDates?.[0];
  const urls = [
    { loc: "/", lastmod: latest, priority: "1.0" },
    { loc: "/insights", lastmod: latest, priority: "0.8" },
    { loc: "/recap", lastmod: latest, priority: "0.8" },
    { loc: "/lang", lastmod: latest, priority: "0.6" },
    ...(index?.languages || []).map((l) => ({ loc: `/lang/${encodeURIComponent(langPath(l))}`, lastmod: latest, priority: "0.6" })),
    ...(index?.availableDates || []).map((d) => ({ loc: `/archive/${d}`, lastmod: d, priority: "0.5" })),
    ...(names?.repos || []).map(([name, , , lastSeen]) => ({ loc: `/repo/${name}`, lastmod: lastSeen, priority: "0.6" })),
  ].slice(0, MAX_URLS);

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(origin + u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority}</priority></url>`).join("\n")}
</urlset>`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
