import { html, raw, escapeHtml } from "../lib/dom.js";
import { formatDay, formatNum, calendarWeeks, sanitizeColor, addDays, langSlug } from "../lib/format.js";

const FALLBACK = ["#e8603c", "#3f8fd2", "#43a66b", "#c98a1b", "#8b68d6", "#d24f8a", "#2aa3a3", "#7c8a99"];
export const colorFor = (lang, colors, i = 0) => sanitizeColor(colors?.[lang]) || FALLBACK[i % FALLBACK.length];

/** Proportional language bar + clickable legend. */
export function langBar(breakdown, { active = "all", limit = 7 } = {}) {
  const top = breakdown.slice(0, limit);
  const rest = breakdown.slice(limit);
  const restCount = rest.reduce((s, l) => s + l.count, 0);
  const total = breakdown.reduce((s, l) => s + l.count, 0) || 1;
  const segs = [...top.map((l, i) => ({ ...l, c: l.color || FALLBACK[i % FALLBACK.length] }))];
  if (restCount) segs.push({ language: "Other", count: restCount, c: "var(--line-strong)", share: restCount / total });

  return html`<div class="langbar">
    <div class="langbar-track" role="img" aria-label="${segs.map((s) => `${s.language} ${Math.round(s.share * 100)}%`).join(", ")}">
      ${segs.map((s) => html`<i style="flex:${s.count};--c:${s.c}" title="${s.language}: ${s.count}"></i>`)}
    </div>
    <div class="langbar-legend">
      ${top.filter((l) => l.language !== "Other").map((l, i) => {
        const slug = langSlug(l.language);
        return html`<button type="button" class="chip" data-lang="${slug}" aria-pressed="${active === slug}">
          <i class="lang-dot" style="--c:${l.color || FALLBACK[i % FALLBACK.length]}"></i>${l.language}<span class="chip-n">${l.count}</span>
        </button>`;
      })}
    </div>
  </div>`;
}

/** GitHub-style calendar of archived days. Each available day is a link. */
/**
 * GitHub-style day grid. `level(d)` (0-4) shades days by intensity, `title(d)` adds hover detail,
 * `href(d)` overrides where a day links to.
 */
export function calendar({ available, selected, end, days = 126, level, title, href = (d) => `/archive/${d}`, label = "Archive calendar" }) {
  const weeks = calendarWeeks(end, days);
  const tabStop = selected && available.has(selected) ? selected : [...weeks.flat()].reverse().find((d) => d && available.has(d));
  const months = [];
  weeks.forEach((w, i) => {
    const first = w.find(Boolean);
    if (first && (i === 0 || first.slice(8) <= "07")) {
      const label = formatDay(first, { month: "short" });
      const prev = months[months.length - 1];
      if (!prev || prev.label !== label) {
        // A partial first month can sit right next to the next label; drop it rather than overlap.
        if (prev && i - prev.i < 3) months.pop();
        months.push({ i, label });
      }
    }
  });
  return html`<div class="cal" style="--weeks:${weeks.length}">
    <div class="cal-months" aria-hidden="true">${months.map((m) => html`<span style="grid-column:${m.i + 1}">${m.label}</span>`)}</div>
    <div class="cal-grid" role="grid" aria-label="${label}">
      ${weeks.map((w) => html`<div class="cal-week" role="row">${w.map((d) => {
        if (!d) return html`<span class="cal-cell is-pad"></span>`;
        const has = available.has(d);
        const text = has ? `${formatDay(d)}${title ? title(d) || "" : ""}` : `${formatDay(d)} (none)`;
        const lv = has && level ? level(d) : 0;
        // Roving tabindex: one tab stop for the whole grid; arrow keys move (see wireCalendarKeys).
        return has
          ? html`<a role="gridcell" class="cal-cell has${lv ? ` l${lv}` : ""}${d === selected ? " is-selected" : ""}" href="${href(d)}" data-date="${d}" tabindex="${d === tabStop ? "0" : "-1"}" title="${text}" aria-label="${text}"${d === selected ? raw(' aria-current="date"') : ""}></a>`
          : html`<span role="gridcell" class="cal-cell" title="${text}"></span>`;
      })}</div>`)}
    </div>
  </div>`;
}

/** One tick per day in the window; filled where the repo was trending. */
export function dotStrip(appearDates, { end, days = 90, height = 18 } = {}) {
  const set = new Set(appearDates);
  const w = 3, gap = 1;
  let rects = "";
  for (let i = 0; i < days; i++) {
    const d = addDays(end, -(days - 1 - i));
    const on = set.has(d);
    rects += `<rect x="${i * (w + gap)}" y="${on ? 0 : height - 4}" width="${w}" height="${on ? height : 4}" rx="1" class="${on ? "on" : "off"}"><title>${escapeHtml(formatDay(d))}${on ? " · trending" : ""}</title></rect>`;
  }
  const width = days * (w + gap) - gap;
  return raw(`<svg class="dotstrip" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="none" role="img" aria-label="Trending on ${set.size} of the last ${days} days">${rects}</svg>`);
}

/** Stacked daily bars of top languages' share of the trending list. */
export function langShareChart(trends, colors, { dates, top = 6 }) {
  const totals = Object.entries(trends)
    .map(([lang, pts]) => ({ lang, total: pts.reduce((s, p) => s + p.count, 0) }))
    .sort((a, b) => b.total - a.total);
  const keep = totals.slice(0, top).map((t) => t.lang);
  const series = keep.map((lang, i) => ({ lang, color: colorFor(lang, colors, i), by: new Map(trends[lang].map((p) => [p.date, p.count])) }));
  const other = new Map();
  for (const { lang } of totals.slice(top)) for (const p of trends[lang]) other.set(p.date, (other.get(p.date) || 0) + p.count);

  const W = 720, H = 180, n = dates.length || 1;
  const bw = W / n;
  let svg = "";
  dates.forEach((d, i) => {
    const counts = series.map((s) => s.by.get(d) || 0);
    const o = other.get(d) || 0;
    const sum = counts.reduce((a, b) => a + b, 0) + o;
    if (!sum) return;
    let y = H;
    const tip = [formatDay(d), ...series.map((s, j) => (counts[j] ? `${s.lang}: ${counts[j]}` : null)).filter(Boolean), o ? `Other: ${o}` : null].filter(Boolean).join("\n");
    svg += `<g class="bar"><title>${escapeHtml(tip)}</title>`;
    [...counts, o].forEach((c, j) => {
      if (!c) return;
      const h = (c / sum) * H;
      y -= h;
      const fill = j < series.length ? series[j].color : "var(--line-strong)";
      svg += `<rect x="${(i * bw + 0.5).toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(1, bw - 1).toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}"/>`;
    });
    svg += `</g>`;
  });

  return html`<figure class="chart">
    ${raw(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart-svg" role="img" aria-label="Language share of trending repos per day">${svg}</svg>`)}
    <figcaption class="chart-axis"><span>${formatDay(dates[0])}</span><span>${formatDay(dates[dates.length - 1])}</span></figcaption>
    <div class="legend">${series.map((s) => html`<span><i class="lang-dot" style="--c:${s.color}"></i>${s.lang}</span>`)}<span><i class="lang-dot" style="--c:var(--line-strong)"></i>Other</span></div>
  </figure>`;
}

/** Horizontal bar used in ranked lists. */
export function meter(value, max, label) {
  const pct = max ? Math.max(2, (value / max) * 100) : 0;
  return html`<span class="meter" title="${label ?? formatNum(value)}"><i style="width:${pct.toFixed(1)}%"></i></span>`;
}

/**
 * Stars gained on each day a repo trended, on a continuous time axis from first appearance
 * to `end`. Days off the list are gaps, so streaks and comebacks read at a glance.
 * @param {[string, number|null, number][]} points  [date, rank, starsGained], any order
 */
export function gainBars(points, { end, height = 120, valueLabel = (v) => `+${formatNum(v)} stars`, what = "Stars gained" } = {}) {
  if (!points?.length) return "";
  const sorted = [...points].sort((a, b) => a[0].localeCompare(b[0]));
  const start = sorted[0][0];
  const days = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1);
  const max = Math.max(1, ...sorted.map((p) => p[2] || 0));
  const W = 720;
  const slot = W / days;
  const bw = Math.max(1, Math.min(slot * 0.8, 14));
  const plotH = height - 4;
  let bars = "";
  for (const [date, rank, gain] of sorted) {
    const i = Math.round((Date.parse(date) - Date.parse(start)) / 86_400_000);
    const h = Math.max(2, ((gain || 0) / max) * plotH);
    const label = `${formatDay(date)} · ${valueLabel(gain || 0)}${rank ? ` · #${rank}` : ""}`;
    bars += `<rect x="${(i * slot + (slot - bw) / 2).toFixed(2)}" y="${(height - h).toFixed(2)}" width="${bw.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(2, bw / 2).toFixed(2)}"${rank === 1 ? ' class="top"' : ""}><title>${escapeHtml(label)}</title></rect>`;
  }
  return html`<figure class="gainbars">
    <div class="gainbars-plot">
      <span class="gainbars-max">${valueLabel(max)}</span>
      ${raw(`<svg viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(`${what} on each of ${sorted.length} days, peak ${valueLabel(max)}`)}">${bars}</svg>`)}
    </div>
    <figcaption><span>${formatDay(start, { month: "short", day: "numeric", year: "numeric" })}</span><span>${formatDay(end, { month: "short", day: "numeric", year: "numeric" })}</span></figcaption>
  </figure>`;
}

/**
 * Arrow-key navigation for calendar grids (one delegated listener for the whole app).
 * Left/Right move a week, Up/Down a day, Home/End to the ends; days without data are skipped.
 */
export function wireCalendarKeys(root) {
  const STEP = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  root.addEventListener("keydown", (e) => {
    const cell = e.target.closest?.(".cal-grid a.cal-cell[data-date]");
    if (!cell || !(e.key in STEP || e.key === "Home" || e.key === "End")) return;
    const grid = cell.closest(".cal-grid");
    const cells = [...grid.querySelectorAll("a.cal-cell[data-date]")];
    let target = null;
    if (e.key === "Home") target = cells[0];
    else if (e.key === "End") target = cells[cells.length - 1];
    else {
      const byDate = new Map(cells.map((c) => [c.dataset.date, c]));
      let d = cell.dataset.date;
      for (let i = 0; i < 120 && !target; i++) {
        d = addDays(d, STEP[e.key]);
        target = byDate.get(d) || null;
        if (d < cells[0].dataset.date || d > cells[cells.length - 1].dataset.date) break;
      }
    }
    e.preventDefault();
    if (!target) return;
    cell.tabIndex = -1;
    target.tabIndex = 0;
    target.focus();
  });
}
