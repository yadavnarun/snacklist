// The Today and Archive pages: one snapshot (date x period x language) as a ranked list.

import { html, mount, on, $, toast, download, copyText } from "../lib/dom.js";
import { api, frequencyIndex } from "../lib/api.js";
import {
  formatNum, formatDay, formatDayLong, relativeDay, timeAgo, langLabel, sortRepos, filterRepos,
  summarize, SORTS, toCSV, plural, daysBetween,
} from "../lib/format.js";
import { prefs } from "../lib/store.js";
import { repoList, skeletonRows, emptyState, errorState } from "../ui/repo-list.js";
import { langBar, calendar } from "../ui/charts.js";
import { icon } from "../ui/icons.js";
import { setHashParams } from "../router.js";

/**
 * @param {HTMLElement} el
 * @param {{ mode: "today" | "archive", date?: string, params: URLSearchParams }} opts
 */
export async function renderSnapshot(el, { mode, date: requestedDate, params }) {
  const s = {
    period: params.get("period") === "weekly" ? "weekly" : "daily",
    lang: params.get("lang") || "all",
    sort: params.get("sort") || prefs.get("sort", "rank"),
    q: params.get("q") || "",
  };
  if (!SORTS[s.sort]) s.sort = "rank";

  mount(el, html`<div class="page">${pageHeadSkeleton()}${skeletonRows()}</div>`);

  let meta;
  try {
    meta = await api.meta();
  } catch (err) {
    return mount(el, errorState(err.message));
  }
  const dates = meta.availableDates || [];
  if (!dates.length) {
    return mount(el, emptyState({ title: "No snapshots yet", body: "The first scrape hasn’t run. Check back after the next 12-hourly run." }));
  }
  const latest = dates[0];
  const date = mode === "today" ? latest : requestedDate && dates.includes(requestedDate) ? requestedDate : requestedDate || latest;
  const available = new Set(dates);

  const [freq, streaks, health] = await Promise.all([
    frequencyIndex(),
    date === latest ? api.streaks().then((d) => new Map(d.current.map((c) => [c.name, c.streak]))).catch(() => new Map()) : new Map(),
    mode === "today" ? api.health().catch(() => null) : null,
  ]);

  let snapshot = null;
  let loadError = null;

  async function load() {
    loadError = null;
    snapshot = null;
    if (!available.has(date)) return;
    try {
      snapshot = await api.snapshot({ date, period: s.period, lang: s.lang });
    } catch (err) {
      if (err.status !== 404) loadError = err.message;
    }
  }

  function view() {
    const repos = snapshot?.repos || [];
    const shown = sortRepos(filterRepos(repos, s.q), s.sort);
    const sum = summarize(repos);
    const idx = dates.indexOf(date);
    const prev = dates[idx + 1];
    const next = idx > 0 ? dates[idx - 1] : null;
    const isWeekly = s.period === "weekly";
    const ctx = { freq, streaks: date === latest && !isWeekly ? streaks : null, date, period: s.period };

    const head =
      mode === "today"
        ? html`<header class="page-head">
            <p class="eyebrow">${relativeDay(date) === "Today" ? formatDayLong(date) : html`Latest snapshot · ${formatDayLong(date)}`}
              ${health?.lastScrape ? html`<span class="dot-sep"></span><span title="${new Date(health.lastScrape).toLocaleString()}">Updated ${timeAgo(health.lastScrape)}</span>` : ""}</p>
            <h1>${isWeekly ? "Trending this week" : "Trending today"}</h1>
            ${lede(sum, isWeekly)}
          </header>`
        : html`<header class="page-head">
            <p class="eyebrow">Archive<span class="dot-sep"></span>${plural(dates.length, "day")} since ${formatDay(dates[dates.length - 1])}</p>
            <div class="date-nav">
              <a class="icon-btn" ${prev ? html`href="#/archive/${prev}${qsSuffix()}"` : html`aria-disabled="true"`} aria-label="Previous day" title="Previous day ([)">${icon("chevL")}</a>
              <h1>${formatDayLong(date)}</h1>
              <a class="icon-btn" ${next ? html`href="#/archive/${next}${qsSuffix()}"` : html`aria-disabled="true"`} aria-label="Next day" title="Next day (])">${icon("chevR")}</a>
              <label class="date-pick btn btn-ghost">${icon("archive")}<span>Jump to…</span>
                <input type="date" id="date-input" value="${date}" min="${dates[dates.length - 1]}" max="${latest}" aria-label="Jump to date">
              </label>
              ${date !== latest ? html`<a class="btn btn-ghost" href="#/archive/${latest}${qsSuffix()}">Latest</a>` : ""}
            </div>
            ${repos.length ? lede(sum, isWeekly) : ""}
          </header>
          <section class="cal-wrap" aria-label="Archive calendar">${calendar({ available, selected: date, end: latest, days: Math.max(126, daysBetween(dates[dates.length - 1], latest) + 1) })}</section>`;

    let body;
    if (loadError) body = errorState(loadError);
    else if (!available.has(date)) body = emptyState({ title: "No snapshot for this day", body: `Nothing was archived on ${formatDay(date)}.`, action: html`<a class="btn" href="#/archive/${latest}">Go to latest</a>` });
    else if (!repos.length) body = emptyState({ title: `No ${s.lang === "all" ? "" : langLabel(s.lang) + " "}repos trending`, body: s.lang !== "all" ? "Try all languages, or another day." : "This snapshot is empty.", action: s.lang !== "all" ? html`<button type="button" class="btn" data-set-lang="all">Show all languages</button>` : "" });
    else if (!shown.length) body = emptyState({ title: "No matches", body: html`Nothing in this list matches “${s.q}”.`, action: html`<button type="button" class="btn" data-clear-filter>Clear filter</button>` });
    else body = repoList(shown, ctx);

    return html`<div class="page">
      ${head}
      ${repos.length && s.lang === "all" ? langBar(sum.languages, { active: s.lang }) : ""}
      ${toolbar(meta.languages || [], repos.length, shown.length)}
      <div id="list">${body}</div>
    </div>`;
  }

  function qsSuffix() {
    const p = new URLSearchParams();
    if (s.period !== "daily") p.set("period", s.period);
    if (s.lang !== "all") p.set("lang", s.lang);
    const str = p.toString();
    return str ? `?${str}` : "";
  }

  function toolbar(languages, total, shown) {
    const langs = [...new Set([...languages, s.lang].filter((l) => l && l !== "all"))].sort();
    return html`<div class="toolbar" role="toolbar" aria-label="List controls">
      <div class="seg" role="radiogroup" aria-label="Period">
        <button type="button" role="radio" data-period="daily" aria-checked="${s.period === "daily"}">${mode === "today" ? "Today" : "Daily"}</button>
        <button type="button" role="radio" data-period="weekly" aria-checked="${s.period === "weekly"}">${mode === "today" ? "This week" : "Weekly"}</button>
      </div>
      <label class="select">
        <span class="sr-only">Language</span>
        <select id="lang-select">
          <option value="all">All languages</option>
          ${langs.map((l) => html`<option value="${l}" ${l === s.lang ? html`selected` : ""}>${langLabel(l)}</option>`)}
        </select>${icon("chevD", { size: 14 })}
      </label>
      <label class="select">
        <span class="sr-only">Sort by</span>
        <select id="sort-select">
          ${Object.entries(SORTS).map(([k, v]) => html`<option value="${k}" ${k === s.sort ? html`selected` : ""}>${v.label}</option>`)}
        </select>${icon("chevD", { size: 14 })}
      </label>
      <div class="filter">
        ${icon("search", { size: 14 })}
        <input type="search" id="filter-input" placeholder="Filter list" value="${s.q}" autocomplete="off" spellcheck="false" aria-label="Filter repositories">
        <span class="filter-count" aria-live="polite">${shown === total ? "" : `${shown}/${total}`}</span>
      </div>
      <details class="menu">
        <summary class="icon-btn" aria-label="More actions" title="More">${icon("more")}</summary>
        <div class="menu-pop" role="menu">
          <button type="button" role="menuitem" data-act="copy">${icon("link")}Copy link to this view</button>
          <button type="button" role="menuitem" data-act="csv">${icon("download")}Download CSV</button>
          <button type="button" role="menuitem" data-act="json">${icon("download")}Download JSON</button>
          <a role="menuitem" href="/api/feed" target="_blank" rel="noopener">${icon("rss")}RSS feed</a>
        </div>
      </details>
    </div>`;
  }

  function syncHash() {
    setHashParams({
      period: s.period === "daily" ? null : s.period,
      lang: s.lang === "all" ? null : s.lang,
      sort: s.sort === "rank" ? null : s.sort,
      q: s.q || null,
    });
  }

  async function update({ reload = false, keepFocus } = {}) {
    if (reload) {
      $("#list", el)?.replaceChildren();
      const list = $("#list", el);
      if (list) mount(list, skeletonRows(6));
      await load();
    }
    const active = document.activeElement?.id;
    const caret = document.activeElement?.selectionStart;
    mount(el, view());
    const restore = keepFocus || active;
    if (restore) {
      const f = document.getElementById(restore);
      if (f && el.contains(f)) {
        f.focus();
        if (caret != null && f.setSelectionRange) try { f.setSelectionRange(caret, caret); } catch {}
      }
    }
  }

  await load();
  mount(el, view());

  // ---- interactions (delegated on this view's root; the root is discarded on navigation) ----
  on(el, "click", "[data-period]", (e, b) => {
    if (s.period === b.dataset.period) return;
    s.period = b.dataset.period;
    syncHash();
    update({ reload: true });
  });
  on(el, "click", "[data-lang]", (e, b) => {
    s.lang = b.getAttribute("aria-pressed") === "true" ? "all" : b.dataset.lang;
    syncHash();
    update({ reload: true });
  });
  on(el, "click", "[data-set-lang]", (e, b) => {
    s.lang = b.dataset.setLang;
    syncHash();
    update({ reload: true });
  });
  on(el, "change", "#lang-select", (e, sel) => {
    s.lang = sel.value;
    syncHash();
    update({ reload: true });
  });
  on(el, "change", "#sort-select", (e, sel) => {
    s.sort = sel.value;
    prefs.set("sort", s.sort);
    syncHash();
    update();
  });
  on(el, "change", "#date-input", (e, inp) => {
    if (inp.value) location.hash = `#/archive/${inp.value}${qsSuffix()}`;
  });
  let t;
  on(el, "input", "#filter-input", (e, inp) => {
    s.q = inp.value;
    clearTimeout(t);
    t = setTimeout(() => {
      syncHash();
      update({ keepFocus: "filter-input" });
    }, 90);
  });
  on(el, "click", "[data-clear-filter]", () => {
    s.q = "";
    syncHash();
    update({ keepFocus: "filter-input" });
  });
  on(el, "click", "[data-action=retry]", () => update({ reload: true }));
  on(el, "click", "[data-act]", async (e, b) => {
    b.closest("details")?.removeAttribute("open");
    const repos = sortRepos(filterRepos(snapshot?.repos || [], s.q), s.sort);
    const base = `snacklist-${date}-${s.period}-${s.lang}`.replace(/[^\w.-]+/g, "_");
    if (b.dataset.act === "csv") download(toCSV(repos), `${base}.csv`, "text/csv");
    if (b.dataset.act === "json") download(JSON.stringify({ date, period: s.period, language: s.lang, repos }, null, 2), `${base}.json`, "application/json");
    if (b.dataset.act === "copy") {
      const url = mode === "today" ? `${location.origin}/#/archive/${date}${qsSuffix()}` : location.href;
      toast((await copyText(url)) ? "Link copied" : "Couldn’t copy link");
    }
  });

  // [ and ] step through archive days.
  el.addEventListener("snack:key", (e) => {
    if (mode !== "archive") return;
    const idx = dates.indexOf(date);
    const target = e.detail === "[" ? dates[idx + 1] : e.detail === "]" ? dates[idx - 1] : null;
    if (target) location.hash = `#/archive/${target}${qsSuffix()}`;
  });
}

function lede(sum, weekly) {
  if (!sum.count) return "";
  const lead = sum.languages.find((l) => l.language !== "Other");
  return html`<p class="lede">
    <strong>${sum.count}</strong> repos gained <strong>${formatNum(sum.gained)}</strong> stars${weekly ? " this week" : ""}.
    ${lead ? html`<strong>${lead.language}</strong> leads with ${lead.count}. ` : ""}
    ${sum.top ? html`Fastest riser: <a href="#/repo/${sum.top.name}">${sum.top.name}</a> <span class="up">+${formatNum(sum.top.todayStars)}</span>.` : ""}
  </p>`;
}

function pageHeadSkeleton() {
  return html`<header class="page-head" aria-hidden="true"><i class="sk" style="width:180px"></i><i class="sk sk-h1"></i><i class="sk" style="width:60%"></i></header>`;
}
