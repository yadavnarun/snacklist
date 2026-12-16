import { html, mount, on, $, $$, toast } from "./lib/dom.js";
import { api, frequencyIndex } from "./lib/api.js";
import { formatNum, langLabel, langHref } from "./lib/format.js";
import { bookmarks, state, subscribe, loadUser, signOut, toggleBookmark, currentTheme, setTheme } from "./lib/store.js";
import { parsePath, startRouter, navigate, interceptLinks } from "./router.js";
import { icon } from "./ui/icons.js";
import { renderSnapshot } from "./views/snapshot.js";
import { renderInsights } from "./views/insights.js";
import { renderRecap } from "./views/recap.js";
import { renderLang } from "./views/lang.js";
import { renderRepo } from "./views/repo.js";
import { renderSaved } from "./views/saved.js";
import { emptyState } from "./ui/repo-list.js";
import { wireCalendarKeys } from "./ui/charts.js";

const TITLES = { today: "Trending today", archive: "Archive", recap: "Weekly recap", lang: "Languages", insights: "Insights", saved: "Saved" };
const app = $("#app");

// ---- routing -----------------------------------------------------------------

let navToken = 0;
const scrollMemory = new Map();
let currentKey = null;

async function route({ pop = false } = {}) {
  const token = ++navToken;
  const r = parsePath();
  if (currentKey) scrollMemory.set(currentKey, scrollY);
  currentKey = `${r.page}/${r.rest.join("/")}`;

  $$("[data-nav]").forEach((a) => a.toggleAttribute("aria-current", a.dataset.nav === r.page));
  $$("[data-nav][aria-current]").forEach((a) => a.setAttribute("aria-current", "page"));
  document.title = `${TITLES[r.page] || "Snacklist"} · Snacklist`;
  closePalette();

  // Fresh root per navigation: view listeners die with it, so nothing leaks between pages.
  const root = document.createElement("div");
  root.className = "view";
  app.replaceChildren(root);

  try {
    if (r.page === "today") await renderSnapshot(root, { mode: "today", params: r.params });
    else if (r.page === "archive") await renderSnapshot(root, { mode: "archive", date: r.rest[0], params: r.params });
    else if (r.page === "recap") await renderRecap(root, r);
    else if (r.page === "lang") await renderLang(root, r);
    else if (r.page === "insights") await renderInsights(root, r);
    else if (r.page === "saved") await renderSaved(root);
    else if (r.page === "repo") await renderRepo(root, r);
    else mount(root, emptyState({ title: "Page not found", action: html`<a class="btn" href="/">Go to Today</a>` }));
  } catch (err) {
    console.error(err);
    if (token === navToken) mount(root, emptyState({ title: "Something broke", body: err.message, action: html`<button class="btn" type="button" data-reload>Reload</button>` }));
  }
  if (token !== navToken) return;
  window.scrollTo(0, pop ? scrollMemory.get(currentKey) ?? 0 : 0);
  // Move focus to the new page's heading so keyboard and screen-reader users land on it
  // (the link they activated was just removed). Skipped on first load and back/forward.
  if (!pop && document.activeElement !== $("#palette-input")) {
    const h1 = root.querySelector("h1");
    if (h1) {
      h1.setAttribute("tabindex", "-1");
      h1.focus({ preventScroll: true });
    }
  }
}

// ---- header: theme, auth, saved count ----------------------------------------

function renderThemeButton() {
  const dark = currentTheme() === "dark";
  mount($("#theme-btn"), icon(dark ? "sun" : "moon", { size: 18 }));
  $("#theme-btn").setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
}

function renderAuth() {
  const slot = $("#auth-slot");
  if (state.user) {
    mount(slot, html`<details class="menu menu-right">
      <summary class="avatar-btn" aria-label="Account menu"><img src="${state.user.avatar_url}" alt="" width="28" height="28"></summary>
      <div class="menu-pop">
        <p class="menu-label">Signed in as <strong>${state.user.username}</strong></p>
        <a href="/saved">${icon("bookmark")}Saved repos</a>
        <button type="button" data-signout>${icon("x")}Sign out</button>
      </div>
    </details>`);
  } else {
    mount(slot, html`<a class="btn btn-ghost btn-sm signin" href="/api/auth/login">${icon("github", { size: 16 })}<span>Sign in</span></a>`);
  }
}

function renderSavedCount() {
  $$("[data-saved-count]").forEach((b) => {
    b.textContent = bookmarks.size || "";
    b.hidden = !bookmarks.size;
  });
}

function refreshSaveButtons(name) {
  const on_ = bookmarks.has(name);
  $$(`[data-save="${CSS.escape(name)}"]`).forEach((b) => {
    b.setAttribute("aria-pressed", on_);
    b.setAttribute("aria-label", `${on_ ? "Remove from saved" : "Save"} ${name}`);
    const svg = b.querySelector("svg");
    if (svg) svg.setAttribute("fill", on_ ? "currentColor" : "none");
    const label = b.querySelector("span");
    if (label) label.textContent = on_ ? "Saved" : "Save";
  });
}

async function onSave(name) {
  const added = await toggleBookmark(name);
  refreshSaveButtons(name);
  toast(added ? `Saved ${name}` : `Removed ${name}`, {
    action: "Undo",
    onAction: async () => {
      await toggleBookmark(name);
      refreshSaveButtons(name);
    },
  });
}

// ---- command palette ------------------------------------------------------------

const palette = $("#palette");
let paletteItems = [];
let paletteSel = 0;
let searchSeq = 0;

const COMMANDS = [
  { label: "Today", hint: "g t", href: "/", icon: "trend" },
  { label: "This week", hint: "", href: "/?period=weekly", icon: "trend" },
  { label: "Archive", hint: "g a", href: "/archive", icon: "archive" },
  { label: "Weekly recap", hint: "g r", href: "/recap", icon: "sparkle" },
  { label: "Languages", hint: "", href: "/lang", icon: "chart" },
  { label: "Insights", hint: "g i", href: "/insights", icon: "chart" },
  { label: "Saved", hint: "g s", href: "/saved", icon: "bookmark" },
  { label: "Toggle theme", hint: "t", run: () => toggleTheme(), icon: "moon" },
  { label: "Keyboard shortcuts", hint: "?", run: () => openHelp(), icon: "keyboard" },
];

function openPalette(initial = "") {
  if (!palette.open) palette.showModal();
  const input = $("#palette-input");
  input.value = initial;
  input.focus();
  updatePalette(initial);
}

function closePalette() {
  if (palette.open) palette.close();
}

async function updatePalette(q) {
  const seq = ++searchSeq;
  const query = q.trim().toLowerCase();
  const cmds = COMMANDS.filter((c) => !query || c.label.toLowerCase().includes(query)).map((c) => ({ ...c, kind: "cmd" }));
  // Language pages: "rust" -> Rust on GitHub Trending.
  if (query.length >= 1) {
    const langs = ((await api.meta().catch(() => null))?.languages || []).filter((l) => l.startsWith(query) || (query.length >= 3 && l.includes(query)));
    if (seq !== searchSeq) return;
    cmds.unshift(...langs.slice(0, 3).map((l) => ({ kind: "cmd", label: `${langLabel(l)} language page`, href: langHref(l), icon: "chart", hint: "" })));
  }
  let repos = [];
  if (query.length >= 2) {
    const local = [...(await frequencyIndex()).values()].filter((r) => r.name.toLowerCase().includes(query)).slice(0, 8);
    repos = local;
    drawPalette(cmds, repos, query, true);
    // Local matches show instantly; the server search waits for a typing pause.
    await new Promise((r) => setTimeout(r, 180));
    if (seq !== searchSeq) return;
    try {
      const res = await api.search(query);
      if (seq !== searchSeq) return;
      const seen = new Set();
      repos = [...res.results, ...local].filter((r) => !seen.has(r.name) && seen.add(r.name)).slice(0, 10);
    } catch {}
  }
  if (seq !== searchSeq) return;
  drawPalette(cmds, repos, query, false);
}

function drawPalette(cmds, repos, query, pending) {
  paletteItems = [
    ...repos.map((r) => ({ kind: "repo", label: r.name, href: `/repo/${r.name}`, r })),
    ...cmds,
  ];
  paletteSel = Math.min(paletteSel, Math.max(0, paletteItems.length - 1));
  if (!query) paletteSel = 0;
  mount($("#palette-list"), html`
    ${repos.length ? html`<li class="pal-group" role="presentation">Repositories</li>` : ""}
    ${paletteItems.map((it, i) => {
      if (i === repos.length && cmds.length) return html`<li class="pal-group" role="presentation">Go to</li>${item(it, i)}`;
      return item(it, i);
    })}
    ${!paletteItems.length && !pending ? html`<li class="pal-empty">No repos found for “${query}”. Search covers repos that trended in the last 90 days.</li>` : ""}
  `);

  function item(it, i) {
    const sel = i === paletteSel;
    if (it.kind === "repo") {
      return html`<li role="option" id="pal-${i}" aria-selected="${sel}" data-i="${i}">
        <span class="pal-main"><span class="pal-title">${it.r.name}</span>${it.r.description ? html`<span class="pal-sub">${it.r.description}</span>` : ""}</span>
        <span class="pal-meta">${it.r.count ? `${it.r.count}× · ` : ""}${it.r.language || ""}</span>
      </li>`;
    }
    return html`<li role="option" id="pal-${i}" aria-selected="${sel}" data-i="${i}">
      <span class="pal-main pal-cmd">${icon(it.icon)}${it.label}</span>${it.hint ? html`<kbd>${it.hint}</kbd>` : ""}
    </li>`;
  }
  if (paletteItems.length) $("#palette-input").setAttribute("aria-activedescendant", `pal-${paletteSel}`);
  else $("#palette-input").removeAttribute("aria-activedescendant");
}

function choosePalette(i) {
  const it = paletteItems[i];
  if (!it) return;
  closePalette();
  if (it.run) it.run();
  else navigate(it.href);
}

function movePalette(d) {
  if (!paletteItems.length) return;
  paletteSel = (paletteSel + d + paletteItems.length) % paletteItems.length;
  $$("#palette-list [role=option]").forEach((li) => li.setAttribute("aria-selected", Number(li.dataset.i) === paletteSel));
  $(`#pal-${paletteSel}`)?.scrollIntoView({ block: "nearest" });
  $("#palette-input").setAttribute("aria-activedescendant", `pal-${paletteSel}`);
}

// ---- keyboard -------------------------------------------------------------------

let pendingG = 0;

function rows() {
  return $$(".view .rows:not(.is-loading) > .row");
}

// The highlighted row is the source of truth (not a stored index): when a list re-renders
// (filter, sort, save) the highlight disappears and o/s/h/Enter correctly act on nothing.
function focusIndex() {
  return rows().findIndex((r) => r.classList.contains("is-focused"));
}

function focusRow(i) {
  const list = rows();
  if (!list.length) return;
  const idx = Math.max(0, Math.min(list.length - 1, i));
  list.forEach((r, j) => r.classList.toggle("is-focused", j === idx));
  const row = list[idx];
  const rect = row.getBoundingClientRect();
  const headerH = $(".header").offsetHeight + 8;
  if (rect.top < headerH || rect.bottom > innerHeight - 70) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: rect.top - headerH - innerHeight / 3, behavior: reduce ? "auto" : "smooth" });
  }
}

function focusedRepo() {
  return $(".view .rows > .row.is-focused")?.dataset.repo;
}

function toggleTheme() {
  setTheme(currentTheme() === "dark" ? "light" : "dark");
}

function openHelp() {
  const d = $("#help");
  if (!d.open) d.showModal();
}

function handleKey(e) {
  if (e.defaultPrevented) return;
  const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return palette.open ? closePalette() : openPalette();
  }
  if (typing) {
    if (e.key === "Escape" && e.target.id === "filter-input") e.target.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if ($("dialog[open]")) return;

  const now = Date.now();
  if (pendingG && now - pendingG < 900) {
    pendingG = 0;
    const map = { t: "/", a: "/archive", r: "/recap", i: "/insights", s: "/saved" };
    if (map[e.key]) {
      e.preventDefault();
      navigate(map[e.key]);
    }
    return;
  }

  switch (e.key) {
    case "/":
      e.preventDefault();
      if ($("#filter-input")) $("#filter-input").focus();
      else openPalette();
      break;
    case "j":
    case "ArrowDown":
      if (e.key === "ArrowDown" && focusIndex() < 0) return;
      e.preventDefault();
      focusRow(focusIndex() + 1);
      break;
    case "k":
    case "ArrowUp":
      if (e.key === "ArrowUp" && focusIndex() < 0) return;
      e.preventDefault();
      focusRow(focusIndex() - 1);
      break;
    case "o":
    case "Enter": {
      // Enter belongs to whatever control has focus; only "o" always opens the highlighted row.
      if (e.key === "Enter" && e.target.closest?.("a, button, summary, [role=button], label")) break;
      const n = focusedRepo();
      if (n) {
        e.preventDefault();
        window.open(`https://github.com/${n}`, "_blank", "noopener");
      }
      break;
    }
    case "h": {
      const n = focusedRepo();
      if (n) navigate(`/repo/${n}`);
      break;
    }
    case "s": {
      const n = focusedRepo();
      if (n) onSave(n);
      break;
    }
    case "t":
      toggleTheme();
      break;
    case "g":
      pendingG = now;
      break;
    case "?":
      openHelp();
      break;
    case "[":
    case "]":
      $(".view")?.dispatchEvent(new CustomEvent("snack:key", { detail: e.key }));
      break;
    case "Escape": {
      const open = $$("details.menu[open]");
      if (open.length) {
        open.forEach((d) => {
          d.removeAttribute("open");
          d.querySelector("summary")?.focus();
        });
        break;
      }
      rows().forEach((r) => r.classList.remove("is-focused"));
      break;
    }
  }
}

// ---- boot -----------------------------------------------------------------------

function boot() {
  renderThemeButton();
  renderAuth();
  renderSavedCount();

  subscribe((what) => {
    if (what === "theme") renderThemeButton();
    if (what === "user") renderAuth();
    if (what === "bookmarks") renderSavedCount();
    if (what === "sync" && state.sync === "error") toast("Couldn’t sync with GitHub. Your saves are kept on this device.", { tone: "error" });
  });

  $("#theme-btn").addEventListener("click", toggleTheme);
  $$("[data-open-palette]").forEach((b) => b.addEventListener("click", () => openPalette()));
  // Delegated instead of inline onclick="" so the CSP can forbid inline handlers.
  on(document, "click", "[data-open-help]", () => openHelp());
  on(document, "click", "[data-reload]", () => location.reload());
  // Views that can retry in place handle this and preventDefault; any other error state
  // (e.g. /api/meta failing before a view wired its listeners) re-runs the route.
  on(document, "click", "[data-action=retry]", (e) => {
    if (!e.defaultPrevented) route({ pop: true });
  });
  on(document, "click", "[data-save]", (e, b) => {
    e.preventDefault();
    onSave(b.dataset.save);
  });
  on(document, "click", "[data-signout]", async () => {
    await signOut();
    toast("Signed out");
  });
  // Close <details> menus on outside click / Escape.
  document.addEventListener("click", (e) => {
    $$("details.menu[open]").forEach((d) => !d.contains(e.target) && d.removeAttribute("open"));
  });

  // Palette wiring.
  $("#palette-input").addEventListener("input", (e) => {
    paletteSel = 0;
    updatePalette(e.target.value);
  });
  $("#palette-input").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (e.preventDefault(), movePalette(1));
    else if (e.key === "ArrowUp") (e.preventDefault(), movePalette(-1));
    else if (e.key === "Enter") (e.preventDefault(), choosePalette(paletteSel));
  });
  on($("#palette-list"), "click", "[data-i]", (e, li) => choosePalette(Number(li.dataset.i)));
  on($("#palette-list"), "mousemove", "[data-i]", (e, li) => {
    const i = Number(li.dataset.i);
    if (i !== paletteSel) {
      paletteSel = i;
      $$("#palette-list [role=option]").forEach((x) => x.setAttribute("aria-selected", Number(x.dataset.i) === i));
    }
  });
  for (const d of $$("dialog")) {
    d.addEventListener("click", (e) => e.target === d && d.close());
  }

  wireCalendarKeys(document); // before handleKey: it preventDefaults arrow keys inside calendars
  document.addEventListener("keydown", handleKey);
  interceptLinks();
  startRouter(route);
  loadUser();

  // Live footer stats.
  api.summary()
    .then((s) => mount($("#footer-stats"), html`${formatNum(s.totalReposTracked)} repos · ${s.daysArchived} days archived · ${s.languagesTracked} languages`))
    .catch(() => {});

  if ("serviceWorker" in navigator && location.hostname !== "localhost") {
    // Check for a new worker on every load so fixes to caching roll out right after a deploy.
    navigator.serviceWorker.register("/sw.js").then((reg) => reg.update()).catch(() => {});
  }
}

boot();
