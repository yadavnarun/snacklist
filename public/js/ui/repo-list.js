import { html } from "../lib/dom.js";
import { formatNum, formatFull, sanitizeColor } from "../lib/format.js";
import { bookmarks } from "../lib/store.js";
import { icon } from "./icons.js";

export function langDot(language, color) {
  if (!language) return "";
  const c = sanitizeColor(color);
  return html`<span class="lang"><i class="lang-dot" style="${c ? `--c:${c}` : ""}"></i>${language}</span>`;
}

export function saveButton(name, { label = false } = {}) {
  const on = bookmarks.has(name);
  return html`<button type="button" class="${label ? "btn btn-ghost" : "icon-btn"} save-btn" data-save="${name}" aria-pressed="${on}"
    aria-label="${on ? "Remove from saved" : "Save"} ${name}" title="${on ? "Saved" : "Save"} (s)">
    ${icon("bookmark", { filled: on })}${label ? html`<span>${on ? "Saved" : "Save"}</span>` : ""}
  </button>`;
}

export function repoName(name, href = `https://github.com/${name}`) {
  const [owner, repo] = name.split("/");
  return html`<a class="row-name" href="${href}" target="_blank" rel="noopener"><span class="owner">${owner}/</span><span class="repo">${repo}</span></a>`;
}

/**
 * @param {object} r     repo from a snapshot
 * @param {object} ctx   { maxGain, period, freq: Map, streaks: Map, date, showRank }
 */
export function repoRow(r, ctx) {
  const hist = ctx.freq?.get(r.name);
  const isNew = hist && ctx.date && hist.firstSeen === ctx.date && hist.count === 1;
  const streak = ctx.streaks?.get(r.name);
  const gain = r.todayStars || 0;
  const pct = ctx.maxGain ? Math.max(3, Math.round((gain / ctx.maxGain) * 100)) : 0;
  const gainLabel = ctx.period === "weekly" ? "this week" : "today";

  return html`<li class="row" data-repo="${r.name}">
    <span class="row-rank"><span class="sr-only">Rank </span>${r.rank}</span>
    <div class="row-main">
      <div class="row-title">
        ${repoName(r.name)}
        ${isNew ? html`<span class="badge badge-new" title="First time on GitHub Trending">${icon("sparkle", { size: 11 })}New</span>` : ""}
        ${streak && streak >= 2 ? html`<span class="badge badge-streak" title="${streak} days in a row on Trending">${icon("flame", { size: 11 })}${streak}d</span>` : ""}
        ${hist && hist.count > 1 && !(streak >= 2) ? html`<span class="badge badge-muted" title="Days on Trending in the last 90">${hist.count}× seen</span>` : ""}
      </div>
      ${r.description ? html`<p class="row-desc">${r.description}</p>` : ""}
      <div class="row-meta">
        ${langDot(r.language, r.languageColor)}
        <span title="${formatFull(r.stars)} stars">${icon("star", { size: 13 })}${formatNum(r.stars)}</span>
        ${r.forks ? html`<span title="${formatFull(r.forks)} forks">${icon("fork", { size: 13 })}${formatNum(r.forks)}</span>` : ""}
        ${r.builtBy?.length
          ? html`<span class="built-by" aria-label="Built by">${r.builtBy.slice(0, 4).map((u) =>
              html`<img src="${u.avatar}?s=40" alt="${u.username}" title="${u.username}" width="18" height="18" decoding="async">`
            )}</span>`
          : ""}
      </div>
    </div>
    <div class="row-side">
      <div class="gain" title="${formatFull(gain)} stars ${gainLabel}">
        <span class="gain-num">+${formatNum(gain)}</span><span class="gain-label">${gainLabel}</span>
      </div>
      <div class="gain-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
    </div>
    <div class="row-actions">
      <a class="icon-btn" href="/repo/${r.name}" aria-label="Trending history for ${r.name}" title="History (h)">${icon("history")}</a>
      ${saveButton(r.name)}
    </div>
  </li>`;
}

export function repoList(repos, ctx) {
  const maxGain = Math.max(0, ...repos.map((r) => r.todayStars || 0));
  return html`<ol class="rows" role="list">${repos.map((r) => repoRow(r, { ...ctx, maxGain }))}</ol>`;
}

export function skeletonRows(n = 8) {
  return html`<ol class="rows is-loading" aria-hidden="true">${Array.from({ length: n }, () => html`
    <li class="row"><span class="row-rank"><i class="sk" style="width:14px"></i></span>
      <div class="row-main"><i class="sk sk-title"></i><i class="sk sk-line"></i><i class="sk sk-meta"></i></div>
      <div class="row-side"><i class="sk" style="width:48px;height:18px"></i></div><div class="row-actions"></div></li>`)}</ol>`;
}

export function emptyState({ title, body, action }) {
  return html`<div class="empty">
    <div class="empty-mark" aria-hidden="true"></div>
    <h2>${title}</h2>
    ${body ? html`<p>${body}</p>` : ""}
    ${action || ""}
  </div>`;
}

export function errorState(message) {
  return emptyState({
    title: "Couldn’t load this",
    body: message,
    action: html`<button type="button" class="btn" data-action="retry">Try again</button>`,
  });
}
