// Weekly recap: a shareable summary of one ISO week of daily GitHub Trending lists.

import { html, mount, on, toast, copyText } from "../lib/dom.js";
import { api, getJSON, frequencyIndex } from "../lib/api.js";
import { formatNum, formatDay, isoWeek, weekRange, addDays, languageBreakdown, plural } from "../lib/format.js";
import { repoName, langDot, saveButton, emptyState, errorState } from "../ui/repo-list.js";
import { langBar, meter } from "../ui/charts.js";
import { icon } from "../ui/icons.js";
import { navigate } from "../router.js";

// Frequency stats cover the newest WINDOW_DAYS snapshots (scripts/analytics-core.js).
const WINDOW_DAYS = 90;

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
  document.title = `Recap ${week} · Snacklist`;

  const nav = html`<div class="date-nav">
    <a class="icon-btn" ${prevWeek ? html`href="/recap/${prevWeek}"` : html`aria-disabled="true"`} aria-label="Previous week" title="Previous week ([)">${icon("chevL")}</a>
    <h1>${formatDay(mon, { month: "short", day: "numeric" })} – ${formatDay(sun, { month: "short", day: "numeric", year: "numeric" })}</h1>
    <a class="icon-btn" ${nextWeek ? html`href="/recap/${nextWeek}"` : html`aria-disabled="true"`} aria-label="Next week" title="Next week (])">${icon("chevR")}</a>
    <button type="button" class="btn btn-ghost date-pick" data-share>${icon("link")}<span>Share</span></button>
  </div>`;
  const head = html`<header class="page-head">
    <p class="eyebrow">Weekly recap<span class="dot-sep"></span>${week}${partial ? html`<span class="dot-sep"></span>in progress` : ""}</p>
    ${nav}
  </header>`;

  if (!inWeek.length) {
    mount(el, html`<div class="page">${head}${emptyState({ title: "No snapshots this week", action: html`<a class="btn" href="/recap">Latest week</a>` })}</div>`);
    return wire();
  }

  let snaps;
  try {
    const [res, freq] = await Promise.all([
      getJSON(`/api/archive?from=${inWeek[0]}&to=${inWeek[inWeek.length - 1]}&period=daily`),
      frequencyIndex(),
    ]);
    snaps = { list: res.snapshots || [], freq };
  } catch (err) {
    mount(el, html`<div class="page">${head}${errorState(err.message)}</div>`);
    return wire();
  }

  // Aggregate the week.
  const repos = new Map();
  for (const s of snaps.list) {
    const day = s.date;
    for (const r of s.repos) {
      const e = repos.get(r.name) || { ...r, days: 0, gained: 0, peak: 0, bestRank: r.rank };
      e.days++;
      e.gained += r.todayStars || 0;
      e.peak = Math.max(e.peak, r.todayStars || 0);
      e.bestRank = Math.min(e.bestRank, r.rank);
      e.last = day;
      Object.assign(e, { description: r.description || e.description, stars: r.stars, language: r.language || e.language, languageColor: r.languageColor || e.languageColor });
      repos.set(r.name, e);
    }
  }
  const all = [...repos.values()];
  const gained = all.reduce((s, r) => s + r.gained, 0);
  // "New" is only knowable when the analytics window reaches back before this week.
  const windowStart = dates[Math.min(dates.length, WINDOW_DAYS) - 1];
  const canTellNew = mon > windowStart;
  const isNew = (r) => {
    const h = snaps.freq.get(r.name);
    return !!h && h.firstSeen >= mon;
  };
  const newcomers = canTellNew ? all.filter(isNew).sort((a, b) => b.gained - a.gained) : [];
  const sticky = [...all].sort((a, b) => b.days - a.days || b.gained - a.gained).slice(0, 8);
  const peaks = [...all].sort((a, b) => b.peak - a.peak).slice(0, 8);
  const topGain = [...all].sort((a, b) => b.gained - a.gained)[0];
  const breakdown = languageBreakdown(all);
  const lead = breakdown.find((l) => l.language !== "Other");
  const peakMax = peaks[0]?.peak || 1;

  mount(el, html`<div class="page">
    ${head}
    <p class="lede">
      <strong>${all.length}</strong> repos made the daily list across ${plural(inWeek.length, "day")}, gaining <strong>${formatNum(gained)}</strong> stars.
      ${newcomers.length ? html`<strong>${newcomers.length}</strong> were new. ` : canTellNew ? "No newcomers: the regulars held the list. " : ""}
      ${lead ? html`<strong>${lead.language}</strong> led with ${lead.count} repos. ` : ""}
      ${topGain ? html`Biggest week: <a href="/repo/${topGain.name}">${topGain.name}</a> <span class="up">+${formatNum(topGain.gained)}</span>.` : ""}
    </p>
    ${langBar(breakdown, { active: null })}

    <div class="grid">
      ${newcomers.length ? html`<section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("sparkle")}New this week</h2><p>First time on the daily list since ${formatDay(windowStart, { month: "short", day: "numeric" })}, by stars gained this week</p></header>
        ${html`<ol class="rows rows-compact">${newcomers.slice(0, 10).map((r) => html`<li class="row" data-repo="${r.name}">
              <div class="row-main">
                <div class="row-title">${repoName(r.name)}</div>
                ${r.description ? html`<p class="row-desc">${r.description}</p>` : ""}
                <div class="row-meta">${langDot(r.language, r.languageColor)}<span class="up">+${formatNum(r.gained)} this week</span><span>best #${r.bestRank}</span><span>${plural(r.days, "day")} on list</span></div>
              </div>
              <div class="row-actions"><a class="icon-btn" href="/repo/${r.name}" aria-label="History for ${r.name}">${icon("history")}</a>${saveButton(r.name)}</div>
            </li>`)}</ol>`}
      </section>` : ""}

      <section class="panel">
        <header class="panel-head"><h2>${icon("flame")}Wouldn’t leave</h2><p>Most days on the list this week</p></header>
        <ol class="mini">${sticky.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val">${r.days}/${inWeek.length}</span><span class="mini-sub">+${formatNum(r.gained)} stars · best #${r.bestRank}</span></li>`)}</ol>
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("trend")}Biggest days</h2><p>Largest single-day star gains</p></header>
        <ol class="mini">${peaks.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.peak)}</span>${meter(r.peak, peakMax)}</li>`)}</ol>
      </section>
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
