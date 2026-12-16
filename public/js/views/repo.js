import { html, mount, on, toast, copyText } from "../lib/dom.js";
import { api, frequencyIndex, languageColors } from "../lib/api.js";
import { formatNum, formatFull, formatDay, daysBetween, plural, langHref } from "../lib/format.js";
import { langDot, saveButton, emptyState } from "../ui/repo-list.js";
import { dotStrip, calendar, gainBars } from "../ui/charts.js";
import { icon } from "../ui/icons.js";

const MIN_CAL_DAYS = 126;

/** All-time history from the API, falling back to the 90-day frequency index. */
async function loadHistory(name) {
  try {
    return (await api.repo(name)).repo;
  } catch (err) {
    if (err.status === 404) return null;
    const freq = await frequencyIndex();
    const r = freq.get(name) || [...freq.values()].find((x) => x.name.toLowerCase() === name.toLowerCase());
    return r ? { ...r, scope: "90d" } : null;
  }
}

export async function renderRepo(el, { rest }) {
  const name = rest.slice(0, 2).join("/");
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) {
    return mount(el, emptyState({ title: "Unknown repository", action: html`<a class="btn" href="/">Back to Today</a>` }));
  }
  if (el.isConnected) document.title = `${name} · Snacklist`; // a newer navigation may have replaced this view
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Repository</p><h1 class="repo-h1">${name}</h1></header><i class="sk sk-card"></i></div>`);

  const [meta, r, streaks, colors] = await Promise.all([
    api.meta().catch(() => ({ availableDates: [] })),
    loadHistory(name),
    api.streaks().catch(() => ({ current: [], allTime: [] })),
    languageColors(),
  ]);
  const latest = meta.availableDates?.[0];
  const canonical = r?.name || name;
  const [owner, repo] = canonical.split("/");
  const allTime = r?.scope === "all-time";

  const head = html`<header class="page-head repo-head">
    <p class="eyebrow"><a href="/">Today</a><span class="dot-sep"></span>Repository history</p>
    <h1 class="repo-h1"><span class="owner">${owner}/</span>${repo}</h1>
    ${r?.description ? html`<p class="lede">${r.description}</p>` : ""}
    <div class="repo-actions">
      <a class="btn btn-primary" href="https://github.com/${canonical}" target="_blank" rel="noopener">${icon("github")}Open on GitHub${icon("ext", { size: 13 })}</a>
      ${saveButton(canonical, { label: true })}
      ${r?.language ? html`<a class="lang-link" href="${langHref(r.language)}" title="${r.language} on GitHub Trending">${langDot(r.language, r.languageColor || colors[r.language])}</a>` : ""}
    </div>
  </header>`;

  if (!r) {
    return mount(el, html`<div class="page">${head}${emptyState({
      title: "Never on the daily Trending list",
      body: "Snacklist keeps history for every repo that has made GitHub’s daily Trending list since the archive began.",
    })}</div>`);
  }

  const cur = streaks.current?.find((s) => s.name === r.name);
  const best = streaks.allTime?.find((s) => s.name === r.name);
  const span = daysBetween(r.firstSeen, r.lastSeen) + 1;
  const dates = r.dates || [];
  const recent = dates.slice(0, 30);
  const calEnd = latest && latest > r.lastSeen ? latest : r.lastSeen;
  const calDays = Math.max(MIN_CAL_DAYS, daysBetween(r.firstSeen, calEnd) + 1);

  const badgeSrc = `${location.origin}/badge/${canonical}.svg`;
  const pageUrl = `${location.origin}/repo/${canonical}`;
  const markdown = `[![Trending on Snacklist](${badgeSrc})](${pageUrl})`;

  mount(el, html`<div class="page">
    ${head}
    <dl class="kpis">
      <div><dt>Days on Trending</dt><dd>${r.count}<small> ${allTime ? "all-time" : "of last 90"}</small></dd></div>
      <div><dt>Best rank</dt><dd>${r.bestRank ? `#${r.bestRank}` : "—"}</dd></div>
      <div><dt>Peak day</dt><dd class="up">+${formatNum(r.maxStars)}<small> stars</small></dd></div>
      <div><dt>Stars now</dt><dd>${formatNum(r.latestStars)}${r.latestStars > r.firstStars ? html`<small class="up"> +${formatNum(r.latestStars - r.firstStars)}</small>` : ""}</dd></div>
    </dl>

    <section class="panel">
      <header class="panel-head"><h2>${icon("history")}${allTime ? "Trending history" : "Last 90 days"}</h2>
        <p>First seen ${formatDay(r.firstSeen)} · last seen ${formatDay(r.lastSeen)}${span > 1 ? ` · ${plural(span, "day")} span` : ""}
        ${cur ? html` · <strong class="streak">${icon("flame", { size: 12 })}${cur.streak}-day streak</strong>` : ""}
        ${best && (!cur || best.longestStreak > cur.streak) ? ` · longest run ${best.longestStreak}d` : ""}</p>
      </header>
      ${allTime
        ? html`<div class="cal-wrap">${calendar({ available: new Set(dates), end: calEnd, days: calDays, label: `Days ${canonical} was trending` })}</div>`
        : latest ? html`<div class="strip-lg">${dotStrip(dates, { end: latest, days: 90, height: 40 })}</div>` : ""}
    </section>

    ${r.points?.length > 1 ? html`<section class="panel">
      <header class="panel-head"><h2>${icon("trend")}Stars gained per trending day</h2>
        <p>Each bar is one day on the list · <span class="legend-inline"><i></i>ranked #1</span> · hover for rank</p></header>
      ${gainBars(r.points, { end: calEnd })}
    </section>` : ""}

    <div class="grid">
      <section class="panel">
        <header class="panel-head"><h2>Appearances</h2><p>Open any day to see the full list</p></header>
        <ul class="pills">${recent.map((d) => html`<li><a class="pill" href="/archive/${d}">${formatDay(d, { month: "short", day: "numeric" })}</a></li>`)}</ul>
        ${dates.length > recent.length ? html`<p class="foot-note">…and ${formatFull(dates.length - recent.length)} earlier.</p>` : ""}
      </section>

      <section class="panel">
        <header class="panel-head"><h2>${icon("sparkle")}README badge</h2><p>Show off your Trending record. Updates automatically.</p></header>
        <div class="badge-embed">
          <img src="/badge/${canonical}.svg" alt="Snacklist badge for ${canonical}" height="20">
          <code class="badge-code">${markdown}</code>
          <button type="button" class="btn btn-ghost" data-copy-badge>${icon("link")}<span>Copy Markdown</span></button>
        </div>
      </section>
    </div>
  </div>`);

  on(el, "click", "[data-copy-badge]", async () => {
    toast((await copyText(markdown)) ? "Badge Markdown copied" : "Couldn’t copy");
  });
}
