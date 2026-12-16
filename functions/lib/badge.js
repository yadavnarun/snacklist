// Flat, shields-style SVG badge. Width is estimated from Verdana 11px glyph widths.

const NARROW = new Set([..."iIl.,:;|!'` "]);
const WIDE = new Set([..."mwMW@#%"]);
function textWidth(s) {
  let w = 0;
  for (const ch of s) w += NARROW.has(ch) ? 3.6 : WIDE.has(ch) ? 9.6 : /[A-Z0-9]/.test(ch) ? 7.4 : 6.6;
  return Math.ceil(w);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

export function badgeMessage(repo) {
  if (!repo) return { text: "not trending yet", color: "#8a7f78" };
  const days = `${repo.count} ${repo.count === 1 ? "day" : "days"}`;
  const peak = repo.bestRank && repo.bestRank <= 10 ? ` · peak #${repo.bestRank}` : "";
  return { text: `trended ${days}${peak}`, color: "#e2552f" };
}

export function renderBadge(label, { text, color }) {
  const lw = textWidth(label) + 30; // room for the logo
  const rw = textWidth(text) + 14;
  const w = lw + rw;
  const title = `${label}: ${text}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#2b2421"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g>
<g fill="#f6a184"><rect x="6" y="11" width="3" height="5" rx=".8"/><rect x="10.5" y="8" width="3" height="8" rx=".8"/><rect x="15" y="5" width="3" height="11" rx=".8"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">
<text x="${lw / 2 + 10}" y="15" fill="#010101" fill-opacity=".3">${esc(label)}</text><text x="${lw / 2 + 10}" y="14">${esc(label)}</text>
<text x="${lw + rw / 2}" y="15" fill="#010101" fill-opacity=".3">${esc(text)}</text><text x="${lw + rw / 2}" y="14">${esc(text)}</text></g></svg>`;
}
