import { html, mount } from "../lib/dom.js";
import { api, frequencyIndex } from "../lib/api.js";
import { formatNum, formatFull, formatDay, daysBetween, plural } from "../lib/format.js";
import { langDot, saveButton, emptyState } from "../ui/repo-list.js";
import { dotStrip } from "../ui/charts.js";
import { icon } from "../ui/icons.js";

export async function renderRepo(el, { rest }) {
  const name = rest.slice(0, 2).join("/");
  if (!/^[\w.-]+\/[\w.-]+$/.test(name)) {
    return mount(el, emptyState({ title: "Unknown repository", action: html`<a class="btn" href="#/">Back to Today</a>` }));
  }
  document.title = `${name} · Snacklist`;
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Repository</p><h1 class="repo-h1">${name}</h1></header><i class="sk sk-card"></i></div>`);

  const [meta, freq, streaks] = await Promise.all([
    api.meta().catch(() => ({ availableDates: [] })),
    frequencyIndex(),
    api.streaks().catch(() => ({ current: [], allTime: [] })),
  ]);
  const r = freq.get(name) || [...freq.values()].find((x) => x.name.toLowerCase() === name.toLowerCase());
  const latest = meta.availableDates?.[0];
  const [owner, repo] = name.split("/");

  const head = html`<header class="page-head repo-head">
    <p class="eyebrow"><a href="#/">Today</a><span class="dot-sep"></span>Repository history</p>
    <h1 class="repo-h1"><span class="owner">${owner}/</span>${repo}</h1>
    ${r?.description ? html`<p class="lede">${r.description}</p>` : ""}
    <div class="repo-actions">
      <a class="btn btn-primary" href="https://github.com/${name}" target="_blank" rel="noopener">${icon("github")}Open on GitHub${icon("ext", { size: 13 })}</a>
      ${saveButton(name, { label: true })}
      ${r?.language ? langDot(r.language, r.languageColor) : ""}
    </div>
  </header>`;

  if (!r) {
    return mount(el, html`<div class="page">${head}${emptyState({
      title: "No trending history in the last 90 days",
      body: "Snacklist only keeps per-repo history for repos that made the daily Trending list recently.",
    })}</div>`);
  }

  const cur = streaks.current?.find((s) => s.name === r.name);
  const best = streaks.allTime?.find((s) => s.name === r.name);
  const span = daysBetween(r.firstSeen, r.lastSeen) + 1;
  const recent = (r.dates || []).slice(0, 30);

  mount(el, html`<div class="page">
    ${head}
    <dl class="kpis">
      <div><dt>Days on Trending</dt><dd>${r.count}<small> of last 90</small></dd></div>
      <div><dt>Best rank</dt><dd>${r.bestRank ? `#${r.bestRank}` : "—"}</dd></div>
      <div><dt>Peak day</dt><dd class="up">+${formatNum(r.maxStars)}<small> stars</small></dd></div>
      <div><dt>Stars now</dt><dd>${formatNum(r.latestStars)}${r.latestStars > r.firstStars ? html`<small class="up"> +${formatNum(r.latestStars - r.firstStars)}</small>` : ""}</dd></div>
    </dl>

    <section class="panel">
      <header class="panel-head"><h2>${icon("history")}Last 90 days</h2>
        <p>First seen ${formatDay(r.firstSeen)} · last seen ${formatDay(r.lastSeen)}${span > 1 ? ` · ${plural(span, "day")} span` : ""}
        ${cur ? html` · <strong class="streak">${icon("flame", { size: 12 })}${cur.streak}-day streak</strong>` : ""}
        ${best && (!cur || best.longestStreak > cur.streak) ? ` · longest run ${best.longestStreak}d` : ""}</p>
      </header>
      ${latest ? html`<div class="strip-lg">${dotStrip(r.dates || [], { end: latest, days: 90, height: 40 })}</div>` : ""}
    </section>

    <section class="panel">
      <header class="panel-head"><h2>Appearances</h2><p>Open any day to see the full list</p></header>
      <ul class="pills">${recent.map((d) => html`<li><a class="pill" href="#/archive/${d}">${formatDay(d, { month: "short", day: "numeric" })}</a></li>`)}</ul>
      ${r.dates.length > recent.length ? html`<p class="foot-note">…and ${formatFull(r.dates.length - recent.length)} earlier.</p>` : ""}
    </section>
  </div>`);
}
