import { html, mount, on, download, toast } from "../lib/dom.js";
import { api, frequencyIndex, latestDate, languageColors } from "../lib/api.js";
import { formatNum, formatDay } from "../lib/format.js";
import { bookmarks, state, subscribe, importBookmarks } from "../lib/store.js";
import { repoName, langDot, saveButton, emptyState } from "../ui/repo-list.js";
import { icon } from "../ui/icons.js";

export async function renderSaved(el) {
  mount(el, html`<div class="page"><header class="page-head"><p class="eyebrow">Saved</p><h1>Your snacklist</h1></header><i class="sk sk-card"></i></div>`);
  // Today's daily list, so saved repos that are trending right now float to the top.
  const [freq, today, colors] = await Promise.all([
    frequencyIndex(),
    latestDate()
      .then((date) => (date ? api.snapshot({ date }) : null))
      .then((snap) => new Map((snap?.repos || []).map((r) => [r.name, r.rank])))
      .catch(() => new Map()),
    languageColors(),
  ]);

  const draw = () => {
    // Redraws replace the list; keep keyboard focus on the same row position (e.g. after unsaving).
    const activeRow = document.activeElement?.closest?.(".row[data-repo]");
    const activeIdx = activeRow ? [...el.querySelectorAll(".row[data-repo]")].indexOf(activeRow) : -1;
    const activeSel = activeRow && document.activeElement.matches("[data-save]") ? "[data-save]" : "a, button";
    render();
    if (activeIdx >= 0) {
      const rowsNow = el.querySelectorAll(".row[data-repo]");
      const target = rowsNow[Math.min(activeIdx, rowsNow.length - 1)];
      const fallback = el.querySelector("h1");
      fallback?.setAttribute("tabindex", "-1");
      (target?.querySelector(activeSel) || fallback)?.focus();
    }
  };

  const render = () => {
    const names = bookmarks.list();
    const items = names
      .map((n) => ({ name: n, h: freq.get(n), rank: today.get(n) }))
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (b.h?.lastSeen || "").localeCompare(a.h?.lastSeen || "") || a.name.localeCompare(b.name));

    const syncCard = state.user
      ? html`<div class="note">
          <img class="avatar" src="${state.user.avatar_url}" alt="" width="28" height="28">
          <p>Synced with <a href="https://github.com/${state.user.username}?tab=stars" target="_blank" rel="noopener">your GitHub “snacklist” star list</a>
            ${state.sync === "syncing" ? html` · <span class="muted">syncing…</span>` : state.sync === "error" ? html` · <span class="warn">last sync failed</span>` : ""}</p>
        </div>`
      : html`<div class="note">
          ${icon("github", { size: 20 })}
          <p><strong>Saved on this device only.</strong> Sign in with GitHub to sync saves across devices and into a “snacklist” star list.</p>
          <a class="btn btn-primary" href="/api/auth/login">Sign in</a>
        </div>`;

    if (!items.length) {
      return mount(el, html`<div class="page">
        <header class="page-head"><p class="eyebrow">Saved</p><h1>Your snacklist</h1></header>
        ${syncCard}
        ${emptyState({
          title: "Nothing saved yet",
          body: html`Hit ${icon("bookmark", { size: 13 })} on any repo (or press <kbd>s</kbd>) to keep it here.`,
          action: html`<div class="row-gap"><a class="btn" href="/">Browse today’s trending</a><label class="btn btn-ghost">Import JSON<input type="file" accept="application/json" id="import" hidden></label></div>`,
        })}
      </div>`);
    }

    mount(el, html`<div class="page">
      <header class="page-head">
        <p class="eyebrow">Saved<span class="dot-sep"></span>${items.length} ${items.length === 1 ? "repo" : "repos"}</p>
        <h1>Your snacklist</h1>
        <div class="row-gap">
          <button type="button" class="btn btn-ghost" data-export>${icon("download")}Export</button>
          <label class="btn btn-ghost">Import<input type="file" accept="application/json" id="import" hidden></label>
        </div>
      </header>
      ${syncCard}
      <ol class="rows rows-compact">${items.map(({ name, h, rank }) => html`<li class="row" data-repo="${name}">
        <div class="row-main">
          <div class="row-title">${repoName(name)}</div>
          ${h?.description ? html`<p class="row-desc">${h.description}</p>` : ""}
          <div class="row-meta">
            ${rank ? html`<span class="trend-badge" title="On the latest daily Trending list">${icon("trend", { size: 12 })}Trending #${rank}</span>` : ""}
            ${h ? langDot(h.language, h.languageColor || colors[h.language]) : ""}
            ${h ? html`<span>${icon("star", { size: 13 })}${formatNum(h.latestStars)}</span><span>Last trending ${formatDay(h.lastSeen, { month: "short", day: "numeric" })}</span><span>${h.count}× in 90d</span>` : html`<span class="muted">Not on Trending in the last 90 days</span>`}
          </div>
        </div>
        <div class="row-actions">
          <a class="icon-btn" href="/repo/${name}" aria-label="History for ${name}" title="History (h)">${icon("history")}</a>
          ${saveButton(name)}
        </div>
      </li>`)}</ol>
    </div>`);
  };

  draw();
  const unsub = subscribe((what) => {
    if (!el.isConnected) return unsub();
    if (what === "bookmarks" || what === "user" || what === "sync") draw();
  });

  on(el, "click", "[data-export]", () => {
    download(JSON.stringify(bookmarks.list(), null, 2), "snacklist-saved.json", "application/json");
  });
  on(el, "change", "#import", async (e, input) => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const names = Array.isArray(data) ? data : data.bookmarks || data.repos?.map((r) => r.name) || [];
      const n = importBookmarks(names);
      toast(n ? `Imported ${n} ${n === 1 ? "repo" : "repos"}` : "Nothing new to import");
    } catch {
      toast("That file isn’t valid JSON", { tone: "error" });
    }
  });
}
