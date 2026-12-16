// Weekly recap: a shareable summary of one ISO week of daily GitHub Trending lists.

import { html, mount, on, toast, copyText } from "../lib/dom.js";
import { api, getJSON, firstSeenIndex } from "../lib/api.js";
import { summarizeWeek, compareWeeks, previousWeek } from "../lib/recap.js";
import { formatNum, formatDay, isoWeek, weekRange, addDays, plural, langHref } from "../lib/format.js";
import { repoName, langDot, saveButton, emptyState, errorState } from "../ui/repo-list.js";
import { langBar, meter } from "../ui/charts.js";
import { icon } from "../ui/icons.js";
import { navigate } from "../router.js";


export async function renderRecap(el, { rest }) {
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Weekly recap</p><i class="sk sk-h1"></i></header><i class="sk sk-card"></i></div>`);

  let meta;
  try {
    meta = await api.meta();
  } catch (err) {
    return mount(el, errorState(err.message));
  }
  const dates = meta.availableDates || [];
  if (!dates.length) return mount(el, emptyState({ title: "No snapshots yet" }));
  const latest = dates[0];
  const oldest = dates[dates.length - 1];
  const week = weekRange(rest[0]) ? rest[0] : isoWeek(latest);
  const [mon, sun] = weekRange(week);
  const inWeek = dates.filter((d) => d >= mon && d <= sun).sort();
  const prevWeek = mon > oldest ? isoWeek(addDays(mon, -1)) : null;
  const nextWeek = sun < latest ? isoWeek(addDays(sun, 1)) : null;
  const partial = sun > latest;
  if (el.isConnected) document.title = `Recap ${week} · Snacklist`; // a newer navigation may have replaced this view

  const nav = html`<div class="date-nav">
    <a class="icon-btn" ${prevWeek ? html`href="/recap/${prevWeek}"` : html`aria-disabled="true"`} aria-label="Previous week" title="Previous week ([)">${icon("chevL")}</a>
    <h1>${formatDay(mon, { month: "short", day: "numeric" })} – ${formatDay(sun, { month: "short", day: "numeric", year: "numeric" })}</h1>
    <a class="icon-btn" ${nextWeek ? html`href="/recap/${nextWeek}"` : html`aria-disabled="true"`} aria-label="Next week" title="Next week (])">${icon("chevR")}</a>
    <span class="date-pick row-gap">
      <a class="btn btn-ghost" href="/api/recap-feed" target="_blank" rel="noopener" title="Subscribe to the weekly recap">${icon("rss")}<span>RSS</span></a>
      <button type="button" class="btn btn-ghost" data-share>${icon("link")}<span>Share</span></button>
    </span>
  </div>`;
  const head = html`<header class="page-head">
    <p class="eyebrow">Weekly recap<span class="dot-sep"></span>${week}${partial ? html`<span class="dot-sep"></span>in progress` : ""}</p>
    ${nav}
  </header>`;

  if (!inWeek.length) {
    mount(el, html`<div class="page">${head}${emptyState({ title: "No snapshots this week", action: html`<a class="btn" href="/recap">Latest week</a>` })}</div>`);
    return wire();
  }

  const prevWeekId = previousWeek(week);
  const [pMon, pSun] = weekRange(prevWeekId);
  const inPrev = dates.filter((d) => d >= pMon && d <= pSun).sort();
  // Only indexed dates count: the index is the source of truth for which days were archived.
  const range = (days) =>
    getJSON(`/api/archive?from=${days[0]}&to=${days[days.length - 1]}&period=daily`).then((r) => (r.snapshots || []).filter((s) => days.includes(s.date)));

  let cur, prev, firsts;
  try {
    [cur, prev, firsts] = await Promise.all([
      range(inWeek),
      inPrev.length ? range(inPrev).catch(() => null) : null,
      firstSeenIndex(),
    ]);
  } catch (err) {
    mount(el, html`<div class="page">${head}${errorState(err.message)}</div>`);
    return wire();
  }

  // "New" means first-ever appearance; only knowable if our history reaches back before this week.
  const knownSince = firsts.since || oldest;
  const canTellNew = mon > knownSince;
  const w = summarizeWeek(cur, { isNew: canTellNew ? (name) => (firsts.map.get(name) || mon) >= mon : null });
  const diff = prev?.length ? compareWeeks(w, summarizeWeek(prev)) : null;
  const lead = w.languages.find((l) => l.language !== "Other");
  const sticky = w.sticky.slice(0, 8);
  const peaks = w.peaks.slice(0, 8);
  const peakMax = peaks[0]?.peak || 1;
  const pct = (x) => `${x > 0 ? "+" : ""}${Math.round(x * 100)} pts`;

  mount(el, html`<div class="page">
    ${head}
    <p class="lede">
      <strong>${w.all.length}</strong> repos made the daily list across ${plural(inWeek.length, "day")}, gaining <strong>${formatNum(w.gained)}</strong> stars.
      ${w.newcomers.length ? html`<strong>${w.newcomers.length}</strong> ${w.newcomers.length === 1 ? "was" : "were"} brand new. ` : canTellNew ? "No newcomers: the regulars held the list. " : ""}
      ${lead ? html`<strong>${lead.language}</strong> led with ${lead.count} repos. ` : ""}
      ${w.top ? html`Biggest week: <a href="/repo/${w.top.name}">${w.top.name}</a> <span class="up">+${formatNum(w.top.gained)}</span>.` : ""}
    </p>
    ${langBar(w.languages, { active: null })}

    <div class="grid">
      ${w.newcomers.length ? html`<section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("sparkle")}New this week</h2><p>First time ever on the daily list${firsts.since ? ` (since ${formatDay(knownSince, { month: "short", day: "numeric" })})` : ""}, by stars gained this week</p></header>
        <ol class="rows rows-compact">${w.newcomers.slice(0, 10).map((r) => html`<li class="row" data-repo="${r.name}">
          <div class="row-main">
            <div class="row-title">${repoName(r.name)}</div>
            ${r.description ? html`<p class="row-desc">${r.description}</p>` : ""}
            <div class="row-meta">${langDot(r.language, r.languageColor)}<span class="up">+${formatNum(r.gained)} this week</span><span>best #${r.bestRank}</span><span>${plural(r.days, "day")} on list</span></div>
          </div>
          <div class="row-actions"><a class="icon-btn" href="/repo/${r.name}" aria-label="History for ${r.name}">${icon("history")}</a>${saveButton(r.name)}</div>
        </li>`)}</ol>
      </section>` : ""}

      <section class="panel">
        <header class="panel-head"><h2>${icon("flame")}Wouldn’t leave</h2><p>Most days on the list this week</p></header>
        <ol class="mini">${sticky.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val">${r.days}/${inWeek.length}</span><span class="mini-sub">+${formatNum(r.gained)} stars · best #${r.bestRank}</span></li>`)}</ol>
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("trend")}Biggest days</h2><p>Largest single-day star gains</p></header>
        <ol class="mini">${peaks.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.peak)}</span>${meter(r.peak, peakMax)}</li>`)}</ol>
      </section>

      ${diff ? html`<section class="panel">
        <header class="panel-head"><h2>${icon("chart")}Language shift</h2><p>Share of the list vs. <a href="/recap/${prevWeekId}">last week</a></p></header>
        ${diff.shifts.length
          ? html`<ol class="mini">${diff.shifts.slice(0, 8).map((s) => html`<li><a class="row-name" href="${langHref(s.language)}">${s.language}</a><span class="mini-val ${s.delta > 0 ? "up" : "down"}">${pct(s.delta)}</span><span class="mini-sub">${Math.round(s.before * 100)}% → ${Math.round(s.now * 100)}%</span></li>`)}</ol>`
          : html`<p class="empty-mini">Same language mix as last week.</p>`}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("history")}Dropped off</h2><p>On the list last week, gone this week · ${diff.returning} stayed</p></header>
        ${diff.dropped.length
          ? html`<ol class="mini">${diff.dropped.slice(0, 8).map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val">${r.days}d</span><span class="mini-sub">last week · best #${r.bestRank}</span></li>`)}</ol>`
          : html`<p class="empty-mini">Nobody left the list.</p>`}
      </section>` : ""}
    </div>

    <p class="foot-note">${icon("archive", { size: 12 })} Days in this recap: ${inWeek.map((d, i) => html`${i ? " · " : ""}<a href="/archive/${d}">${formatDay(d, { weekday: "short" })}</a>`)}</p>
  </div>`);
  wire();

  function wire() {
    on(el, "click", "[data-share]", async () => {
      const url = `${location.origin}/recap/${week}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: `GitHub Trending recap, ${week}`, url });
          return;
        } catch {}
      }
      toast((await copyText(url)) ? "Link copied" : "Couldn’t copy link");
    });
    el.addEventListener("snack:key", (e) => {
      const target = e.detail === "[" ? prevWeek : e.detail === "]" ? nextWeek : null;
      if (target) navigate(`/recap/${target}`);
    });
  }
}
