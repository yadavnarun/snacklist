// Language page: /lang/<name>. All-time leaderboard, share of the list over time, and today's list.

import { html, mount } from "../lib/dom.js";
import { api, allTimeIndex, frequencyIndex } from "../lib/api.js";
import { formatFull, formatDay, langFromPath, langLabel, langHref, sanitizeColor } from "../lib/format.js";
import { repoName, saveButton, repoList, emptyState, errorState } from "../ui/repo-list.js";
import { gainBars, meter } from "../ui/charts.js";
import { icon } from "../ui/icons.js";

const LEADERS = 20;
const TODAY_ROWS = 10;

export async function renderLang(el, { rest }) {
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Language</p><i class="sk sk-h1"></i></header><i class="sk sk-card"></i></div>`);

  let meta;
  try {
    meta = await api.meta();
  } catch (err) {
    return mount(el, errorState(err.message));
  }
  const languages = meta.languages || [];
  const slug = langFromPath(rest[0], languages);
  if (!slug) {
    return mount(el, html`<div class="page">
      <header class="page-head"><p class="eyebrow">Languages</p><h1>Pick a language</h1></header>
      <ul class="pills">${languages.map((l) => html`<li><a class="pill" href="${langHref(l)}">${langLabel(l)}</a></li>`)}</ul>
    </div>`);
  }

  const latest = meta.availableDates?.[0];
  const [all, days, freq, today, colors] = await Promise.all([
    allTimeIndex(),
    api.days().then((d) => d.days || null).catch(() => null),
    frequencyIndex(),
    latest ? api.snapshot({ date: latest, lang: slug }).catch(() => null) : null,
    api.languageTrends().then((d) => d.colors || {}).catch(() => ({})),
  ]);

  // Display name as GitHub spells it ("C#", "Jupyter Notebook"), from any data that has it.
  const pool = all || [...freq.values()];
  const name = pool.find((r) => r.language && r.language.toLowerCase() === slug)?.language || langLabel(slug);
  const color = sanitizeColor(colors[name]);
  if (el.isConnected) document.title = `${name} on GitHub Trending · Snacklist`; // a newer navigation may have replaced this view

  const mine = pool.filter((r) => r.language === name);
  const leaders = [...mine].sort((a, b) => b.count - a.count || (b.maxStars || 0) - (a.maxStars || 0)).slice(0, LEADERS);
  const leadMax = leaders[0]?.count || 1;
  const scope = all ? "since the archive began" : "in the last 90 days";

  // Share of each day's list taken by this language.
  const series = Object.entries(days || {})
    .filter(([, d]) => d.count)
    .map(([date, d]) => [date, null, Math.round(((d.langs?.[name] || 0) / d.count) * 100)]);
  const ledDays = Object.values(days || {}).filter((d) => d.lead === name).length;
  const recent = series.sort((a, b) => a[0].localeCompare(b[0])).slice(-30);
  const avgShare = recent.length ? Math.round(recent.reduce((s, p) => s + p[2], 0) / recent.length) : null;
  const todayRepos = today?.repos || [];

  mount(el, html`<div class="page">
    <header class="page-head">
      <p class="eyebrow"><a href="/insights">Insights</a><span class="dot-sep"></span>Language</p>
      <h1 class="lang-h1"><i class="lang-dot" style="${color ? `--c:${color}` : ""}"></i>${name}</h1>
      <p class="lede">How <strong>${name}</strong> does on GitHub Trending: the repos that keep coming back, and how much of the daily list it takes.</p>
    </header>

    <dl class="kpis">
      <div><dt>Repos trending ${all ? "ever" : "(90d)"}</dt><dd>${formatFull(mine.length)}</dd></div>
      <div><dt>On today’s list</dt><dd>${todayRepos.length}<small> repos</small></dd></div>
      <div><dt>Avg share, 30 days</dt><dd>${avgShare == null ? "—" : `${avgShare}%`}</dd></div>
      <div><dt>Days leading the list</dt><dd>${days ? formatFull(ledDays) : "—"}</dd></div>
    </dl>

    ${series.length > 1 ? html`<section class="panel">
      <header class="panel-head"><h2>${icon("chart")}Share of the daily list</h2><p>Percent of each day’s Trending repos written in ${name}</p></header>
      ${gainBars(series, { end: series[series.length - 1][0], valueLabel: (v) => `${v}%`, what: `${name} share` })}
    </section>` : ""}

    <div class="grid">
      <section class="panel panel-wide">
        <header class="panel-head"><h2>${icon("trend")}Most days on Trending</h2><p>${name} repos, ${scope}</p></header>
        ${leaders.length
          ? html`<ol class="ranked">${leaders.map((r, i) => html`<li>
              <span class="ranked-n">${i + 1}</span>
              <div class="ranked-main">
                <div class="ranked-title">${repoName(r.name, `/repo/${r.name}`)}</div>
                ${meter(r.count, leadMax)}
              </div>
              <span class="ranked-val"><strong>${r.count}</strong> days${r.bestRank === 1 ? html` · <span class="up">#1</span>` : ""}</span>
              ${saveButton(r.name)}
            </li>`)}</ol>`
          : html`<p class="empty-mini">No ${name} repos ${scope}.</p>`}
      </section>
    </div>

    <section class="section">
      <header class="panel-head"><h2>${icon("sparkle")}Trending in ${name} ${latest ? `on ${formatDay(latest, { month: "short", day: "numeric" })}` : ""}</h2>
        ${todayRepos.length > TODAY_ROWS ? html`<p><a href="/?lang=${encodeURIComponent(slug)}">See all ${todayRepos.length}</a></p>` : ""}</header>
      ${todayRepos.length
        ? repoList(todayRepos.slice(0, TODAY_ROWS), { freq, date: latest, period: "daily" })
        : emptyState({ title: `No ${name} repos trending today`, body: `GitHub’s ${name} list was empty at the last snapshot.` })}
    </section>
    <p class="foot-note">${icon("rss", { size: 12 })} <a href="/api/feed?lang=${encodeURIComponent(slug)}">RSS for ${name}</a> · <a href="/lang">All ${languages.length} languages</a></p>
  </div>`);
}
