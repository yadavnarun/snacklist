import { html, mount, on } from "../lib/dom.js";
import { api, allTimeIndex } from "../lib/api.js";
import { formatNum, formatFull, formatDay, addDays, daysBetween, plural } from "../lib/format.js";
import { repoName, langDot, saveButton, emptyState, errorState } from "../ui/repo-list.js";
import { dotStrip, langShareChart, meter } from "../ui/charts.js";
import { icon } from "../ui/icons.js";
import { setQueryParams } from "../router.js";

const RANGES = { 7: "7 days", 30: "30 days", 90: "90 days", all: "All time" };

export async function renderInsights(el, { params }) {
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Insights</p><h1>What keeps trending</h1></header><div class="grid-skel"><i class="sk sk-card"></i><i class="sk sk-card"></i></div></div>`);

  let data;
  try {
    const [meta, frequency, streaks, langTrends, allTime, days] = await Promise.all([
      api.meta(), api.frequency(), api.streaks(), api.languageTrends(),
      allTimeIndex(),
      api.days().then((d) => d.days || null).catch(() => null),
    ]);
    data = { meta, frequency, streaks, langTrends, allTime, days };
  } catch (err) {
    if (err.status === 404) return mount(el, emptyState({ title: "No insights yet", body: "Insights appear after the first few scrapes have been archived." }));
    mount(el, errorState(err.message));
    on(el, "click", "[data-action=retry]", (e) => (e.preventDefault(), renderInsights(el, { params })));
    return;
  }

  const parseRange = (v) => (v === "all" ? (data.allTime?.length ? "all" : 90) : RANGES[Number(v)] ? Number(v) : 30);
  let range = parseRange(params.get("range"));

  const draw = () => mount(el, view(data, range));
  draw();
  on(el, "click", "[data-range]", (e, b) => {
    range = parseRange(b.dataset.range);
    setQueryParams({ range: range === 30 ? null : range });
    draw();
  });
}

function view(data, range) {
  const { meta, frequency, streaks, langTrends } = data;
  const latest = meta.availableDates?.[0];
  if (!latest) return emptyState({ title: "No data yet" });
  if (range === "all") return allTimeView(data);
  const since = addDays(latest, -(range - 1));
  const windowDates = (meta.availableDates || []).filter((d) => d >= since).sort();

  // Recompute counts within the selected range from each repo's appearance dates.
  const repos = (frequency.repos || [])
    .map((r) => {
      const inRange = (r.dates || []).filter((d) => d >= since);
      return { ...r, inRange: inRange.length };
    })
    .filter((r) => r.inRange > 0);

  const hall = [...repos].sort((a, b) => b.inRange - a.inRange || b.maxStars - a.maxStars).slice(0, 12);
  const breakouts = [...repos].sort((a, b) => b.maxStars - a.maxStars).slice(0, 8);
  const newcomers = repos
    .filter((r) => r.firstSeen >= addDays(latest, -6))
    .sort((a, b) => b.maxStars - a.maxStars)
    .slice(0, 8);
  const growth = repos
    .filter((r) => r.firstStars > 0 && r.latestStars > r.firstStars && r.firstSeen !== r.lastSeen)
    .map((r) => ({ ...r, grew: r.latestStars - r.firstStars }))
    .sort((a, b) => b.grew - a.grew)
    .slice(0, 8);
  const current = (streaks.current || []).slice(0, 8);
  const longest = (streaks.allTime || []).filter((s) => s.to >= since).slice(0, 8);
  const langCount = Object.keys(langTrends.trends || {}).length;

  const breakMax = breakouts[0]?.maxStars || 1;

  return html`<div class="page">
    <header class="page-head">
      <p class="eyebrow">Insights<span class="dot-sep"></span>${formatDay(windowDates[0])} – ${formatDay(latest)}</p>
      <h1>What keeps trending</h1>
      <div class="seg" role="radiogroup" aria-label="Range">
        ${rangeButtons(data, range)}
      </div>
    </header>

    <dl class="kpis">
      <div><dt>Snapshots</dt><dd>${formatFull(windowDates.length)}</dd></div>
      <div><dt>Distinct repos</dt><dd>${formatFull(repos.length)}</dd></div>
      <div><dt>Languages</dt><dd>${formatFull(langCount)}</dd></div>
      <div><dt>Longest live streak</dt><dd>${current[0] ? plural(current[0].streak, "day") : "—"}</dd></div>
    </dl>

    <div class="grid">
      <section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("trend")}Hall of fame</h2><p>Most days on Trending in the last ${RANGES[range]}</p></header>
        ${hall.length ? html`<ol class="ranked">${hall.map((r, i) => html`<li>
          <span class="ranked-n">${i + 1}</span>
          <div class="ranked-main">
            <div class="ranked-title">${repoName(r.name, `/repo/${r.name}`)}${langDot(r.language, r.languageColor || langTrends.colors?.[r.language])}</div>
            ${dotStrip(r.dates || [], { end: latest, days: range })}
          </div>
          <span class="ranked-val"><strong>${r.inRange}</strong> days</span>
          ${saveButton(r.name)}
        </li>`)}</ol>` : emptyMini()}
        ${hall.length ? html`<p class="foot-note">${icon("history", { size: 12 })} Each tick is a day; tall ticks mark days the repo was trending.</p>` : ""}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("flame")}On a streak</h2><p>Trending every day, right now</p></header>
        ${current.length ? html`<ol class="mini">${current.map((s) => html`<li>${repoName(s.name, `/repo/${s.name}`)}<span class="mini-val">${s.streak}d</span><span class="mini-sub">since ${formatDay(s.since, { month: "short", day: "numeric" })}</span></li>`)}</ol>` : emptyMini("No repo is on a 2+ day streak.")}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("sparkle")}Breakouts</h2><p>Biggest single-day star gains</p></header>
        ${breakouts.length ? html`<ol class="mini">${breakouts.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.maxStars)}</span>${meter(r.maxStars, breakMax)}</li>`)}</ol>` : emptyMini()}
      </section>

      <section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("chart")}Language share</h2><p>Share of the daily list by language</p></header>
        ${windowDates.length > 1 ? langShareChart(langTrends.trends || {}, langTrends.colors, { dates: windowDates }) : emptyMini("Needs at least two days of data.")}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>New this week</h2><p>First appeared in the last 7 days</p></header>
        ${newcomers.length ? html`<ol class="mini">${newcomers.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.maxStars)}</span><span class="mini-sub">${formatDay(r.firstSeen, { month: "short", day: "numeric" })}</span></li>`)}</ol>` : emptyMini("No newcomers this week.")}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>Grew the most</h2><p>Total stars gained while on Trending</p></header>
        ${growth.length ? html`<ol class="mini">${growth.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.grew)}</span><span class="mini-sub">over ${daysBetween(r.firstSeen, r.lastSeen)}d</span></li>`)}</ol>` : emptyMini()}
      </section>

      ${longest.length ? html`<section class="panel">
        <header class="panel-head"><h2>Longest runs</h2><p>Consecutive days on Trending</p></header>
        <ol class="mini">${longest.map((s) => html`<li>${repoName(s.name, `/repo/${s.name}`)}<span class="mini-val">${s.longestStreak}d</span><span class="mini-sub">${formatDay(s.from, { month: "short", day: "numeric" })}–${formatDay(s.to, { month: "short", day: "numeric" })}</span></li>`)}</ol>
      </section>` : ""}
    </div>
  </div>`;
}

function rangeButtons(data, range) {
  return Object.entries(RANGES)
    .filter(([k]) => k !== "all" || data.allTime?.length)
    .map(([k, v]) => html`<button type="button" role="radio" data-range="${k}" aria-checked="${String(k) === String(range)}">${v}</button>`);
}

/** Leaderboards over every archived day, from the all-time name index and per-day stats. */
function allTimeView(data) {
  const { meta, streaks, allTime, days, langTrends } = data;
  const dates = [...(meta.availableDates || [])].sort();
  const hall = [...allTime].sort((a, b) => b.count - a.count || (b.maxStars || 0) - (a.maxStars || 0)).slice(0, 15);
  const breakouts = [...allTime].sort((a, b) => (b.maxStars || 0) - (a.maxStars || 0)).slice(0, 8);
  const numberOnes = allTime.filter((r) => r.bestRank === 1).length;
  const longest = (streaks.allTime || []).slice(0, 8);
  const hallMax = hall[0]?.count || 1;
  const breakMax = breakouts[0]?.maxStars || 1;

  // Language share across every day, from days.json per-language counts.
  const trends = {};
  for (const [date, d] of Object.entries(days || {})) {
    for (const [lang, count] of Object.entries(d.langs || {})) (trends[lang] ||= []).push({ date, count });
  }
  const langTotals = Object.entries(trends).map(([lang, pts]) => [lang, pts.reduce((s, p) => s + p.count, 0)]).sort((a, b) => b[1] - a[1]);

  return html`<div class="page">
    <header class="page-head">
      <p class="eyebrow">Insights<span class="dot-sep"></span>${formatDay(dates[0])} – ${formatDay(dates[dates.length - 1])}</p>
      <h1>What keeps trending</h1>
      <div class="seg" role="radiogroup" aria-label="Range">${rangeButtons(data, "all")}</div>
    </header>

    <dl class="kpis">
      <div><dt>Snapshots</dt><dd>${formatFull(dates.length)}</dd></div>
      <div><dt>Repos ever trending</dt><dd>${formatFull(allTime.length)}</dd></div>
      <div><dt>Reached #1</dt><dd>${formatFull(numberOnes)}</dd></div>
      <div><dt>Longest run ever</dt><dd>${longest[0] ? plural(longest[0].longestStreak, "day") : "—"}</dd></div>
    </dl>

    <div class="grid">
      <section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("trend")}All-time hall of fame</h2><p>Most days on the daily list since ${formatDay(dates[0])}</p></header>
        <ol class="ranked">${hall.map((r, i) => html`<li>
          <span class="ranked-n">${i + 1}</span>
          <div class="ranked-main">
            <div class="ranked-title">${repoName(r.name, `/repo/${r.name}`)}${r.language ? langDot(r.language, langTrends.colors?.[r.language]) : ""}</div>
            ${meter(r.count, hallMax)}
          </div>
          <span class="ranked-val"><strong>${r.count}</strong> days</span>
          ${saveButton(r.name)}
        </li>`)}</ol>
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("sparkle")}Biggest days ever</h2><p>Largest single-day star gains</p></header>
        <ol class="mini">${breakouts.map((r) => html`<li>${repoName(r.name, `/repo/${r.name}`)}<span class="mini-val up">+${formatNum(r.maxStars)}</span>${meter(r.maxStars, breakMax)}</li>`)}</ol>
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("flame")}Longest runs</h2><p>Consecutive days on Trending</p></header>
        ${longest.length ? html`<ol class="mini">${longest.map((s) => html`<li>${repoName(s.name, `/repo/${s.name}`)}<span class="mini-val">${s.longestStreak}d</span><span class="mini-sub">${formatDay(s.from, { month: "short", day: "numeric" })}–${formatDay(s.to, { month: "short", day: "numeric", year: "numeric" })}</span></li>`)}</ol>` : emptyMini()}
      </section>

      ${langTotals.length ? html`<section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("chart")}Language share, all time</h2><p>Share of the daily list by language · <a href="/lang">explore by language</a></p></header>
        ${langShareChart(trends, langTrends.colors, { dates: Object.keys(days).sort() })}
      </section>` : ""}
    </div>
  </div>`;
}

function emptyMini(text = "Not enough data yet.") {
  return html`<p class="empty-mini">${text}</p>`;
}
