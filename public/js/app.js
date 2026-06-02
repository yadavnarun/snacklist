// Theme
const savedTheme = localStorage.getItem("theme");
if (savedTheme) {
  document.documentElement.setAttribute("data-theme", savedTheme);
} else if (matchMedia("(prefers-color-scheme: dark)").matches) {
  document.documentElement.setAttribute("data-theme", "dark");
}
function updateThemeColor(isDark) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = isDark ? "#2a1f1c" : "#d4542c";
}
updateThemeColor(document.documentElement.getAttribute("data-theme") === "dark");
if (localStorage.getItem("cb-mode") === "true") document.documentElement.setAttribute("data-cb", "true");

function initThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  const update = () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    btn.textContent = isDark ? "☀️" : "🌙";
    updateThemeColor(isDark);
  };
  update();
  btn.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const next = isDark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
    update();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!localStorage.getItem("theme")) {
      document.documentElement.setAttribute("data-theme", e.matches ? "dark" : "light");
      update();
    }
  });
}

function initCBToggle() {
  const btn = document.getElementById("cb-toggle");
  if (!btn) return;
  if (localStorage.getItem("cb-mode") === "true") {
    document.documentElement.setAttribute("data-cb", "true");
  }
  btn.addEventListener("click", () => {
    const active = document.documentElement.getAttribute("data-cb") === "true";
    if (active) {
      document.documentElement.removeAttribute("data-cb");
      localStorage.removeItem("cb-mode");
    } else {
      document.documentElement.setAttribute("data-cb", "true");
      localStorage.setItem("cb-mode", "true");
    }
  });
}

const API = "/api";

// Global search
let searchDebounce;
function initGlobalSearch() {
  const input = document.getElementById("global-search");
  const results = document.getElementById("search-results");

  input.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    const q = input.value.trim();
    if (q.length < 2) {
      results.classList.remove("active");
      return;
    }
    searchDebounce = setTimeout(() => runGlobalSearch(q), 300);
  });

  input.addEventListener("focus", () => {
    if (input.value.trim().length >= 2) results.classList.add("active");
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".global-search")) results.classList.remove("active");
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      results.classList.remove("active");
      input.blur();
    }
  });
}

async function runGlobalSearch(q) {
  const results = document.getElementById("search-results");
  results.innerHTML = '<div class="search-status">Searching...</div>';
  results.classList.add("active");

  const t0 = performance.now();
  const data = await fetchJSON(`${API}/search?q=${encodeURIComponent(q)}`);
  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);

  if (!data?.results?.length) {
    results.innerHTML = `<div class="search-status">No repos found <span class="search-timing">${elapsed}s</span></div>`;
    return;
  }

  const total = data.total || data.results.length;
  const shown = Math.min(data.results.length, 10);

  results.innerHTML =
    `<div class="search-stats">${total} result${total !== 1 ? "s" : ""} in ${elapsed}s</div>` +
    data.results
    .slice(0, 10)
    .map(
      (r) => `
    <a href="https://github.com/${escapeHtml(r.name)}" target="_blank" rel="noopener" role="option" class="search-result-item">
      <div class="search-result-name">${escapeHtml(r.name)}</div>
      ${r.description ? `<div class="search-result-desc">${escapeHtml(r.description)}</div>` : ""}
      <div class="search-result-meta">
        Trended ${r.count} day${r.count !== 1 ? "s" : ""}
        ${r.language ? ` &middot; ${escapeHtml(r.language)}` : ""}
        &middot; Last seen ${r.lastSeen}
      </div>
    </a>
  `
    )
    .join("") +
    (total > shown ? `<div class="search-more">${total - shown} more results</div>` : "");
}
let appState = {
  period: "daily",
  language: "all",
  date: new Date().toISOString().split("T")[0],
  index: null,
  summary: null,
  user: null,
  syncStatus: "idle",
};

const fetchCache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

async function fetchJSON(url, retries = 1) {
  const cached = fetchCache.get(url);
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      if (retries > 0 && res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1000));
        return fetchJSON(url, retries - 1);
      }
      return null;
    }
    const data = await res.json();
    fetchCache.set(url, { data, ts: Date.now() });
    if (fetchCache.size > 100) {
      const oldest = fetchCache.keys().next().value;
      fetchCache.delete(oldest);
    }
    return data;
  } catch {
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, 1000));
      return fetchJSON(url, retries - 1);
    }
    return null;
  }
}

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function formatDate(dateStr) {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function timeAgo(isoStr) {
  if (!isoStr) return "";
  const diff = Date.now() - new Date(isoStr).getTime();
  if (diff < 0) return "just now";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

async function loadIndex() {
  appState.index = await fetchJSON(`${API}/meta`);
  appState.summary = await fetchJSON(`${API}/analytics?type=summary`);
  if (appState.index?.availableDates?.length > 0) {
    appState.date = appState.index.availableDates[0];
  }
  updateStats();
}

function updateStats() {
  const s = appState.summary;
  document.getElementById("stat-repos").textContent = s
    ? formatNum(s.totalReposTracked)
    : "—";
  document.getElementById("stat-days").textContent = s ? s.daysArchived : "—";
  document.getElementById("stat-langs").textContent = s
    ? s.languagesTracked
    : "—";
  const updatedEl = document.getElementById("stat-updated");
  if (s?.lastUpdated) {
    const hoursAgo = (Date.now() - new Date(s.lastUpdated).getTime()) / 3600000;
    updatedEl.textContent = timeAgo(s.lastUpdated);
    updatedEl.classList.toggle("stale-warn", hoursAgo > 13 && hoursAgo <= 24);
    updatedEl.classList.toggle("stale-error", hoursAgo > 24);
    updatedEl.title = hoursAgo > 13 ? "Data may be outdated — scraper hasn’t run recently" : "";
  } else {
    updatedEl.textContent = "—";
    updatedEl.className = "stat-value";
    updatedEl.title = "";
  }
  const footerStats = document.getElementById("footer-stats");
  if (footerStats && s) {
    const parts = [`${formatNum(s.totalReposTracked)} repos tracked`, `${s.daysArchived} days archived`, `${s.languagesTracked} languages`];
    if (s.oldestSnapshot) parts.push(`since ${s.oldestSnapshot}`);
    footerStats.textContent = parts.join(" · ");
  }
}

function langToSlug(lang) {
  return lang.toLowerCase().replace(/[#+]/g, (c) => c === "#" ? "%23" : c === "+" ? "%2B" : c).replace(/\s+/g, "-");
}

function buildLanguageSelect(selected) {
  const langs = appState.index?.languages || [];
  let html = `<select id="lang-select"><option value="all">All Languages</option>`;
  for (const lang of langs) {
    const sel = lang === selected ? "selected" : "";
    const display =
      lang.charAt(0).toUpperCase() + lang.slice(1).replace(/-/g, " ");
    html += `<option value="${lang}" ${sel}>${display}</option>`;
  }
  html += `</select>`;
  return html;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildZip(files) {
  const enc = new TextEncoder();
  const localHeaders = [];
  const centralHeaders = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const dataBytes = enc.encode(file.content);
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(14, crc, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localHeaders.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralHeaders.push(central);

    offset += local.length;
  }

  const centralSize = centralHeaders.reduce((s, c) => s + c.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const parts = [...localHeaders, ...centralHeaders, endRecord];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const result = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { result.set(p, pos); pos += p.length; }
  return new Blob([result], { type: "application/zip" });
}

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function exportRepos(repos, format, prefix) {
  const date = new Date().toISOString().split("T")[0];
  const filename = `${prefix}-${date}`;
  if (format === "json") {
    downloadFile(JSON.stringify(repos, null, 2), `${filename}.json`, "application/json");
  } else {
    const headers = ["rank", "name", "language", "stars", "forks", "todayStars", "description"];
    const rows = repos.map((r) =>
      headers.map((h) => {
        const val = r[h] ?? "";
        const str = String(val);
        return str.includes(",") || str.includes('"') || str.includes("\n") ? `"${str.replace(/"/g, '""')}"` : str;
      }).join(",")
    );
    downloadFile([headers.join(","), ...rows].join("\n"), `${filename}.csv`, "text/csv");
  }
}

function buildExportMenu(id) {
  return `<div class="export-group">
    <button class="toggle-btn" id="${id}-csv" title="Download CSV">CSV</button>
    <button class="toggle-btn" id="${id}-json" title="Download JSON">JSON</button>
  </div>`;
}

function getShareUrl() {
  const { page } = parseHash();
  const params = new URLSearchParams();
  if (appState.period !== "daily") params.set("period", appState.period);
  if (appState.language !== "all") params.set("lang", appState.language);
  if (page === "archive") {
    const dateInput = document.getElementById("archive-date");
    if (dateInput?.value) params.set("date", dateInput.value);
  }
  const qs = params.toString();
  const base = location.origin + location.pathname;
  return `${base}#/${page || "trending"}${qs ? "?" + qs : ""}`;
}

function shareCurrentView(btn) {
  const url = getShareUrl();
  navigator.clipboard.writeText(url).then(() => {
    const prev = btn.textContent;
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = prev; }, 1500);
  }, () => {
    const input = document.createElement("input");
    input.value = url;
    document.body.appendChild(input);
    input.select();
    document.execCommand("copy");
    document.body.removeChild(input);
    const prev = btn.textContent;
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = prev; }, 1500);
  });
}

function buildShareButton() {
  return '<button class="toggle-btn share-btn" title="Copy link to current view">Share</button>';
}

function sanitizeColor(color) {
  if (!color) return null;
  return /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : null;
}

function getBookmarks() {
  try { return JSON.parse(localStorage.getItem("bookmarks") || "[]"); } catch { return []; }
}

function toggleBookmark(name) {
  const bm = getBookmarks();
  const idx = bm.indexOf(name);
  const added = idx < 0;
  if (added) bm.push(name); else bm.splice(idx, 1);
  localStorage.setItem("bookmarks", JSON.stringify(bm));
  updateBookmarkBadge();
  if (appState.user) {
    pushBookmarks();
    fetch("/api/github-star", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo: name, action: added ? "star" : "unstar" }),
    }).catch(() => {});
  }
  return added;
}

function updateTrendingBadge(count) {
  const badge = document.getElementById("trending-badge");
  if (!badge) return;
  badge.textContent = count > 0 ? count : "";
  badge.style.display = count > 0 ? "" : "none";
}

function updateBookmarkBadge() {
  const badge = document.getElementById("bookmarks-badge");
  if (!badge) return;
  const count = getBookmarks().length;
  badge.textContent = count > 0 ? count : "";
  badge.style.display = count > 0 ? "" : "none";
}

function isBookmarked(name) {
  return getBookmarks().includes(name);
}

async function checkAuth() {
  try {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    if (res.ok) {
      appState.user = await res.json();
      return true;
    }
  } catch {}
  appState.user = null;
  return false;
}

async function syncBookmarks() {
  if (!appState.user) return;
  appState.syncStatus = "syncing";
  updateSyncIndicator();
  try {
    const res = await fetch("/api/bookmarks", { credentials: "same-origin" });
    if (!res.ok) throw new Error("fetch failed");
    const data = await res.json();
    const remoteNames = data.bookmarks.map((b) => b.repo_name);
    const localNames = getBookmarks();
    const merged = [...new Set([...localNames, ...remoteNames])];
    localStorage.setItem("bookmarks", JSON.stringify(merged));
    updateBookmarkBadge();
    const putRes = await fetch("/api/bookmarks", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookmarks: merged }),
    });
    if (!putRes.ok) throw new Error("put failed");
    appState.syncStatus = "synced";
  } catch {
    appState.syncStatus = "error";
  }
  updateSyncIndicator();
}

async function pushBookmarks() {
  if (!appState.user) return;
  appState.syncStatus = "syncing";
  updateSyncIndicator();
  try {
    const res = await fetch("/api/bookmarks", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookmarks: getBookmarks() }),
    });
    appState.syncStatus = res.ok ? "synced" : "error";
  } catch {
    appState.syncStatus = "error";
  }
  updateSyncIndicator();
}

function updateSyncIndicator() {
  const el = document.getElementById("sync-indicator");
  if (!el) return;
  const icons = { idle: "", syncing: "⟳", synced: "✓", error: "!" };
  const classes = { idle: "", syncing: "sync-spinning", synced: "sync-ok", error: "sync-err" };
  el.textContent = icons[appState.syncStatus] || "";
  el.className = `sync-indicator ${classes[appState.syncStatus] || ""}`;
  el.title = appState.syncStatus === "error" ? "Sync failed — click to retry" : `Bookmarks ${appState.syncStatus}`;
}

async function handleLogout() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  appState.user = null;
  appState.syncStatus = "idle";
  updateAuthUI();
  const { page } = parseHash();
  if (page === "bookmarks") renderBookmarks();
}

function updateAuthUI() {
  const navContainer = document.querySelector(".nav");
  const existingAuth = document.getElementById("auth-nav");
  if (existingAuth) existingAuth.remove();

  const el = document.createElement("div");
  el.id = "auth-nav";
  el.className = "auth-nav";

  if (appState.user) {
    el.innerHTML = `
      <div class="auth-user" id="auth-user-toggle">
        <img src="${escapeHtml(appState.user.avatar_url)}?s=48" alt="${escapeHtml(appState.user.username)}" class="auth-avatar">
        <span class="auth-username">${escapeHtml(appState.user.username)}</span>
      </div>
      <div class="auth-dropdown" id="auth-dropdown" hidden>
        <div class="auth-dropdown-info">Signed in as <strong>${escapeHtml(appState.user.username)}</strong></div>
        <button class="auth-dropdown-btn" id="auth-logout-btn">Sign out</button>
      </div>
    `;
  } else {
    el.innerHTML = `<a href="/api/auth/login" class="auth-signin-btn">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path></svg>
      Sign in
    </a>`;
  }

  navContainer.appendChild(el);

  document.getElementById("auth-user-toggle")?.addEventListener("click", () => {
    const dd = document.getElementById("auth-dropdown");
    if (dd) dd.hidden = !dd.hidden;
  });
  document.getElementById("auth-logout-btn")?.addEventListener("click", handleLogout);
}

function renderSkeletonCards(count = 5) {
  return Array.from({ length: count }, () => `
    <div class="repo-card skeleton-card" aria-hidden="true">
      <div class="skeleton-rank skeleton-pulse"></div>
      <div class="repo-info">
        <div class="skeleton-line skeleton-pulse" style="width:40%;height:14px;margin-bottom:8px"></div>
        <div class="skeleton-line skeleton-pulse" style="width:80%;height:10px;margin-bottom:6px"></div>
        <div class="skeleton-line skeleton-pulse" style="width:30%;height:10px"></div>
      </div>
    </div>
  `).join("");
}

function renderRepoCard(repo) {
  const safeColor = sanitizeColor(repo.languageColor);
  const langDot = safeColor
    ? `<span class="lang-dot" style="background:${safeColor}"></span>`
    : "";
  const avatars = (repo.builtBy || [])
    .slice(0, 5)
    .map(
      (u) =>
        `<img data-src="${escapeHtml(u.avatar)}${u.avatar.includes('?') ? '&' : '?'}s=40" alt="${escapeHtml(u.username)}" title="${escapeHtml(u.username)}" class="lazy-img">`
    )
    .join("");

  const allAvatars = (repo.builtBy || [])
    .map(
      (u) =>
        `<a href="https://github.com/${escapeHtml(u.username)}" target="_blank" rel="noopener" title="${escapeHtml(u.username)}" class="expand-contributor"><img data-src="${escapeHtml(u.avatar)}${u.avatar.includes('?') ? '&' : '?'}s=40" alt="${escapeHtml(u.username)}" class="lazy-img expand-contributor-img"> ${escapeHtml(u.username)}</a>`
    )
    .join("");

  return `
    <div class="repo-card" role="button" tabindex="0">
      <div class="repo-rank">#${repo.rank}${repo.rankChange ? `<span class="rank-change ${repo.rankChange > 0 ? "up" : "down"}" title="${repo.rankChange > 0 ? "+" : ""}${repo.rankChange} vs yesterday">${repo.rankChange > 0 ? "&#9650;" : "&#9660;"}${Math.abs(repo.rankChange)}</span>` : ""}</div>
      <div class="repo-info">
        <div class="repo-name"><a href="${escapeHtml(repo.url)}" target="_blank" rel="noopener">${escapeHtml(repo.name)}</a>${isBookmarked(repo.name) ? '<span class="bookmark-badge">WATCHING</span>' : ""}${repo.isNew ? '<span class="new-badge">NEW</span>' : ""}${repo.risingFast ? '<span class="rising-badge">RISING</span>' : ""}</div>
        ${repo.description ? `<div class="repo-desc">${escapeHtml(repo.description)}</div>` : ""}
        <div class="repo-meta">
          ${repo.language ? `<span class="lang-chip" data-lang="${escapeHtml(repo.language)}">${langDot} ${escapeHtml(repo.language)}</span>` : ""}
          <span class="star-count" ${repo.firstStars != null && repo.latestStars != null ? `title="${formatNum(repo.firstStars)} → ${formatNum(repo.latestStars)}${repo.starGrowth ? ` (${repo.starGrowth > 0 ? "+" : ""}${((repo.starGrowth / repo.firstStars) * 100).toFixed(1)}%)` : ""}"` : ""}>&#9733; ${formatNum(repo.stars)}</span>
          ${repo.starGrowth ? `<span class="star-growth ${repo.starGrowth > 0 ? "up" : "down"}" title="Star change since first archived">${repo.starGrowth > 0 ? "+" : ""}${formatNum(repo.starGrowth)}</span>` : ""}
          <span>&#9741; ${formatNum(repo.forks)}</span>
        </div>
        ${avatars ? `<div class="repo-avatars">${avatars}</div>` : ""}
        ${repo.freqDates ? `<div class="hover-sparkline">${renderSparkline(repo.freqDates, appState.index?.availableDates?.length ? [...appState.index.availableDates].sort() : repo.freqDates, { width: 120, height: 20 })}</div>` : ""}
      </div>
      <div class="repo-stars-delta">
        ${repo.todayStars ? `&#9650; ${formatNum(repo.todayStars)}` : ""}
        <a href="#/repo?name=${encodeURIComponent(repo.name)}" class="repo-history-link" title="View trending history">History</a>
      </div>
      <div class="repo-expand" hidden>
        ${repo.description ? `<p class="expand-desc">${escapeHtml(repo.description)}</p>` : ""}
        ${allAvatars ? `<div class="expand-avatars">${allAvatars}</div>` : ""}
        <div class="expand-actions">
          <a href="${escapeHtml(repo.url)}" target="_blank" rel="noopener">GitHub</a>
          <a href="#/repo?name=${encodeURIComponent(repo.name)}">Trending History</a>
          <button class="bookmark-btn" data-repo="${escapeHtml(repo.name)}">${isBookmarked(repo.name) ? "★ Unwatch" : "☆ Watch"}</button>
        </div>
      </div>
    </div>
  `;
}

// --- TRENDING PAGE ---

async function renderTrending() {
  const app = document.getElementById("app");
  const staleHours = appState.summary?.lastUpdated
    ? (Date.now() - new Date(appState.summary.lastUpdated).getTime()) / 3600000
    : 999;
  const freshClass = staleHours > 13 ? "stale" : "";
  const freshText = appState.summary?.lastUpdated
    ? timeAgo(appState.summary.lastUpdated)
    : "unknown";

  app.innerHTML = `
    <div class="controls">
      <div class="toggle-group">
        <button class="toggle-btn ${appState.period === "daily" ? "active" : ""}" data-period="daily">Daily</button>
        <button class="toggle-btn ${appState.period === "weekly" ? "active" : ""}" data-period="weekly">Weekly</button>
        <button class="toggle-btn" id="compare-periods-btn">Compare</button>
      </div>
      ${buildLanguageSelect(appState.language)}
      ${buildSortSelect()}
      <div class="search-box">
        <input type="text" id="search-input" placeholder="Filter repos..." autocomplete="off">
      </div>
      <span id="repo-counter" class="repo-counter"></span>
      ${buildExportMenu("export-trending")}
      ${buildViewToggle()}
      ${buildShareButton()}
      <div class="freshness">
        <span class="freshness-dot ${freshClass}"></span>
        Updated ${freshText}
        <button class="refresh-btn" id="refresh-btn">Refresh</button>
      </div>
    </div>
    <div id="repo-list" class="repo-list">
      <div class="loading"><div class="spinner"></div> Loading trending repos...</div>
    </div>
  `;

  setupTrendingListeners();
  await loadTrendingData();
}

let currentRepos = [];

function setupTrendingListeners() {
  document.querySelectorAll(".toggle-btn[data-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.period = btn.dataset.period;
      syncHash();
      renderTrending();
    });
  });
  document.getElementById("lang-select")?.addEventListener("change", (e) => {
    appState.language = e.target.value;
    syncHash();
    loadTrendingData();
  });
  document.getElementById("refresh-btn")?.addEventListener("click", () => {
    fetchCache.clear();
    loadTrendingData();
  });
  document.getElementById("search-input")?.addEventListener("input", (e) => {
    filterRepos(e.target.value);
  });
  document.getElementById("sort-select")?.addEventListener("change", (e) => {
    localStorage.setItem("trending-sort", e.target.value);
    sortRepos(e.target.value);
  });
  document.getElementById("compare-periods-btn")?.addEventListener("click", loadComparePeriods);
  document.getElementById("export-trending-csv")?.addEventListener("click", () => exportRepos(currentRepos, "csv", "trending"));
  document.getElementById("export-trending-json")?.addEventListener("click", () => exportRepos(currentRepos, "json", "trending"));
  document.querySelector("#app .share-btn")?.addEventListener("click", (e) => shareCurrentView(e.target));
}

function buildSortSelect(id = "sort-select", storageKey = "trending-sort") {
  const saved = localStorage.getItem(storageKey) || "rank";
  const opts = [["rank", "Rank"], ["stars", "Total Stars"], ["delta", "Stars Today"], ["name", "Name"]];
  return `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}"${v === saved ? " selected" : ""}>${l}</option>`).join("")}</select>`;
}

function updateRepoCounter(shownCount, totalCount) {
  const el = document.getElementById("repo-counter");
  if (!el) return;
  if (shownCount < totalCount) {
    el.textContent = `${shownCount} of ${totalCount} repos`;
  } else {
    el.textContent = `${totalCount} repos`;
  }
}

function sortRepos(sortBy) {
  const sorted = [...currentRepos];
  switch (sortBy) {
    case "stars":
      sorted.sort((a, b) => b.stars - a.stars);
      break;
    case "delta":
      sorted.sort((a, b) => (b.todayStars || 0) - (a.todayStars || 0));
      break;
    case "name":
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    default:
      sorted.sort((a, b) => a.rank - b.rank);
  }
  const container = document.getElementById("repo-cards") || document.getElementById("repo-list");
  renderPagedList(sorted, container);
  updateRepoCounter(sorted.length, currentRepos.length);
}

function filterRepos(query) {
  const container = document.getElementById("repo-cards") || document.getElementById("repo-list");
  if (!query.trim()) {
    renderPagedList(currentRepos, container);
    updateRepoCounter(currentRepos.length, currentRepos.length);
    return;
  }
  const q = query.toLowerCase();
  const filtered = currentRepos.filter(
    (r) =>
      r.name.toLowerCase().includes(q) ||
      (r.description && r.description.toLowerCase().includes(q)) ||
      (r.language && r.language.toLowerCase().includes(q))
  );
  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state"><h3>No matches for "${escapeHtml(query)}"</h3></div>`;
    updateRepoCounter(0, currentRepos.length);
    return;
  }
  renderPagedList(filtered, container);
  updateRepoCounter(filtered.length, currentRepos.length);
}

async function loadTrendingData() {
  const container = document.getElementById("repo-list");
  container.innerHTML = renderSkeletonCards(5);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split("T")[0];

  const [data, prevData, freqData] = await Promise.all([
    fetchJSON(
      `${API}/trending?period=${appState.period}&lang=${appState.language}&date=${appState.date}`
    ),
    fetchJSON(
      `${API}/trending?period=${appState.period}&lang=${appState.language}&date=${yesterdayStr}`
    ),
    fetchJSON(`${API}/analytics?type=frequency`),
  ]);

  if (!data?.repos?.length) {
    currentRepos = [];
    container.innerHTML = `
      <div class="empty-state">
        <h3>No trending data yet</h3>
        <p>Data will appear after the first scrape runs. Check back soon.</p>
      </div>
    `;
    return;
  }

  const prevMap = new Map((prevData?.repos || []).map((r) => [r.name, r]));
  const freqMap = new Map((freqData?.repos || []).map((r) => [r.name, r]));
  const starValues = data.repos.map((r) => r.todayStars || 0).filter((v) => v > 0);
  const avgStars = starValues.length > 0 ? starValues.reduce((a, b) => a + b, 0) / starValues.length : 0;
  const risingThreshold = avgStars * 2;
  currentRepos = data.repos.map((r) => {
    const prev = prevMap.get(r.name);
    const freq = freqMap.get(r.name);
    const starGrowth = freq?.firstStars != null && freq?.latestStars != null && freq.latestStars !== freq.firstStars
      ? freq.latestStars - freq.firstStars : null;
    return {
      ...r,
      isNew: prevData?.repos?.length > 0 && !prev,
      rankChange: prev ? prev.rank - r.rank : 0,
      starGrowth,
      firstStars: freq?.firstStars ?? null,
      latestStars: freq?.latestStars ?? null,
      freqDates: freq?.dates || null,
      risingFast: (r.todayStars || 0) > risingThreshold && risingThreshold > 0,
    };
  });

  updateTrendingBadge(currentRepos.length);
  const newCount = currentRepos.filter((r) => r.isNew).length;
  const fetchedAtHtml = data.fetchedAt ? `<p class="snapshot-time">Snapshot ${timeAgo(data.fetchedAt)}</p>` : "";
  container.innerHTML = `
    ${renderWhatsHot(currentRepos)}
    <p class="trending-summary">${buildTrendingSummary(currentRepos, newCount)}</p>
    ${renderTrendingHeatmap(freqData)}
    ${renderLangMiniBar(currentRepos)}
    ${fetchedAtHtml}
    <div id="repo-cards"></div>
  `;
  const savedSort = localStorage.getItem("trending-sort") || "rank";
  if (savedSort !== "rank") sortRepos(savedSort);
  else {
    renderPagedList(currentRepos, document.getElementById("repo-cards"));
    updateRepoCounter(currentRepos.length, currentRepos.length);
  }
  initWhatsHotToggle();
  notifyBookmarkedTrending(currentRepos);
}

function renderLangMiniBar(repos) {
  const langCounts = {};
  const langColors = {};
  for (const r of repos) {
    if (!r.language) continue;
    langCounts[r.language] = (langCounts[r.language] || 0) + 1;
    if (r.languageColor && !langColors[r.language]) langColors[r.language] = r.languageColor;
  }
  const sorted = Object.entries(langCounts).sort((a, b) => b[1] - a[1]);
  if (sorted.length < 2) return "";
  const total = repos.length;
  const segments = sorted.map(([lang, count]) => {
    const pct = ((count / total) * 100).toFixed(1);
    const safe = sanitizeColor(langColors[lang]);
    const color = safe || `hsl(${[...lang].reduce((h, c) => h + c.charCodeAt(0), 0) % 360}, 55%, 55%)`;
    return `<div class="mini-bar-seg" style="width:${pct}%;background:${color}" title="${escapeHtml(lang)}: ${count} (${pct}%)"></div>`;
  }).join("");
  const legend = sorted.slice(0, 8).map(([lang]) => {
    const safe = sanitizeColor(langColors[lang]);
    const color = safe || `hsl(${[...lang].reduce((h, c) => h + c.charCodeAt(0), 0) % 360}, 55%, 55%)`;
    return `<span class="mini-bar-label"><span class="lang-dot" style="background:${color}"></span>${escapeHtml(lang)}</span>`;
  }).join("");
  return `<div class="mini-bar-wrap"><div class="mini-bar">${segments}</div><div class="mini-bar-legend">${legend}${sorted.length > 8 ? `<span class="mini-bar-label text-muted">+${sorted.length - 8} more</span>` : ""}</div></div>`;
}

function buildTrendingSummary(repos, newCount) {
  if (!repos.length) return "";
  const parts = [];
  const periodLabel = appState.period === "daily" ? "today" : "this week";

  const langCounts = {};
  for (const r of repos) if (r.language) langCounts[r.language] = (langCounts[r.language] || 0) + 1;
  const topLangs = Object.entries(langCounts).sort((a, b) => b[1] - a[1]);
  if (topLangs.length > 0) {
    const [topLang, topCount] = topLangs[0];
    const pct = ((topCount / repos.length) * 100).toFixed(0);
    parts.push(`<strong>${escapeHtml(topLang)}</strong> leads with ${topCount} repo${topCount !== 1 ? "s" : ""} (${pct}%)`);
  }

  const fastest = repos.reduce((a, b) => (b.todayStars || 0) > (a.todayStars || 0) ? b : a, repos[0]);
  if (fastest.todayStars > 0) {
    parts.push(`fastest riser is <a href="#/repo?name=${encodeURIComponent(fastest.name)}">${escapeHtml(fastest.name)}</a> (+${formatNum(fastest.todayStars)})`);
  }

  if (newCount > 0) parts.push(`<span class="diff-added">${newCount} new</span> since yesterday`);

  const totalStars = repos.reduce((s, r) => s + (r.todayStars || 0), 0);
  if (totalStars > 0) {
    const avg = Math.round(totalStars / repos.length);
    parts.push(`${formatNum(totalStars)} stars gained ${periodLabel} (~${formatNum(avg)}/repo)`);
  }

  return `${repos.length} repos trending ${periodLabel}. ${parts.join(" · ")}.`;
}

function notifyBookmarkedTrending(repos) {
  const bookmarks = getBookmarks();
  if (!bookmarks.length) return;
  const trending = repos.filter((r) => bookmarks.includes(r.name));
  if (!trending.length) return;
  if (!("Notification" in window)) return;
  if (Notification.permission === "denied") return;

  const lastNotified = localStorage.getItem("last-bookmark-notify");
  const today = new Date().toISOString().split("T")[0];
  if (lastNotified === today) return;

  const show = () => {
    const names = trending.map((r) => r.name).slice(0, 5);
    new Notification("Watched repos trending!", {
      body: names.join(", ") + (trending.length > 5 ? ` +${trending.length - 5} more` : ""),
      icon: "/icons/icon-192.svg",
      tag: "bookmark-alert",
    });
    localStorage.setItem("last-bookmark-notify", today);
  };

  if (Notification.permission === "granted") show();
  else Notification.requestPermission().then((p) => { if (p === "granted") show(); });
}

async function loadComparePeriods() {
  const container = document.getElementById("repo-list");
  container.innerHTML = `<div class="loading"><div class="spinner"></div> Loading comparison...</div>`;

  const [dailyData, weeklyData] = await Promise.all([
    fetchJSON(`${API}/trending?period=daily&lang=${appState.language}&date=${appState.date}`),
    fetchJSON(`${API}/trending?period=weekly&lang=${appState.language}&date=${appState.date}`),
  ]);

  const dailyRepos = dailyData?.repos || [];
  const weeklyRepos = weeklyData?.repos || [];
  const dailyNames = new Set(dailyRepos.map((r) => r.name));
  const weeklyNames = new Set(weeklyRepos.map((r) => r.name));

  function renderCompareCard(r, otherSet) {
    const inOther = otherSet.has(r.name);
    return `<div class="repo-card compact">
      <div class="repo-rank">#${r.rank}</div>
      <div class="compare-card-info">
        <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="repo-name">${escapeHtml(r.name)}</a>
        ${r.language ? `<span class="repo-lang">${sanitizeColor(r.languageColor) ? `<span class="lang-dot" style="background:${sanitizeColor(r.languageColor)}"></span> ` : ""}${escapeHtml(r.language)}</span>` : ""}
        ${!inOther ? `<span class="badge new-badge">UNIQUE</span>` : ""}
      </div>
      <span class="compare-card-stars">&#9733; ${formatNum(r.stars)}${r.todayStars ? ` <span class="diff-added">+${formatNum(r.todayStars)}</span>` : ""}</span>
    </div>`;
  }

  const shared = dailyRepos.filter((r) => weeklyNames.has(r.name)).length;

  container.innerHTML = `
    <div class="compare-summary">
      <span><strong>${dailyRepos.length}</strong> daily</span>
      <span>&middot;</span>
      <span><strong>${weeklyRepos.length}</strong> weekly</span>
      <span>&middot;</span>
      <span><strong>${shared}</strong> shared</span>
      <span>&middot;</span>
      <span><strong>${dailyRepos.filter((r) => !weeklyNames.has(r.name)).length}</strong> daily-only</span>
      <span>&middot;</span>
      <span><strong>${weeklyRepos.filter((r) => !dailyNames.has(r.name)).length}</strong> weekly-only</span>
    </div>
    <div class="compare-columns">
      <div class="compare-col">
        <h3>Daily Trending</h3>
        ${dailyRepos.length ? dailyRepos.map((r) => renderCompareCard(r, weeklyNames)).join("") : `<p class="text-muted">No daily data</p>`}
      </div>
      <div class="compare-col">
        <h3>Weekly Trending</h3>
        ${weeklyRepos.length ? weeklyRepos.map((r) => renderCompareCard(r, dailyNames)).join("") : `<p class="text-muted">No weekly data</p>`}
      </div>
    </div>
  `;
}

function renderWhatsHot(repos) {
  const hot = repos
    .filter((r) => r.todayStars > 0)
    .sort((a, b) => b.todayStars - a.todayStars)
    .slice(0, 5);
  if (hot.length === 0) return "";
  const collapsed = localStorage.getItem("whats-hot-collapsed") === "1";
  const cards = hot
    .map(
      (r) => `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="hot-card">
        <span class="hot-stars">&#9733; ${formatNum(r.todayStars)}</span>
        <span class="hot-name">${escapeHtml(r.name)}</span>
        ${r.language ? `<span class="hot-lang">${sanitizeColor(r.languageColor) ? `<span class="lang-dot" style="background:${sanitizeColor(r.languageColor)}"></span> ` : ""}${escapeHtml(r.language)}</span>` : ""}
      </a>`
    )
    .join("");
  return `<div class="whats-hot${collapsed ? " collapsed" : ""}">
    <h3 class="whats-hot-title" id="whats-hot-toggle" role="button" tabindex="0" aria-expanded="${!collapsed}">
      <span class="whats-hot-arrow">${collapsed ? "&#9654;" : "&#9660;"}</span> What's Hot
    </h3>
    <div class="hot-cards"${collapsed ? ' style="display:none"' : ""}>${cards}</div>
  </div>`;
}

function initWhatsHotToggle() {
  const toggle = document.getElementById("whats-hot-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", toggleWhatsHot);
  toggle.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleWhatsHot(); } });
}

function toggleWhatsHot() {
  const section = document.querySelector(".whats-hot");
  if (!section) return;
  const cards = section.querySelector(".hot-cards");
  const arrow = section.querySelector(".whats-hot-arrow");
  const toggle = document.getElementById("whats-hot-toggle");
  const isCollapsed = section.classList.toggle("collapsed");
  cards.style.display = isCollapsed ? "none" : "";
  arrow.innerHTML = isCollapsed ? "&#9654;" : "&#9660;";
  toggle.setAttribute("aria-expanded", String(!isCollapsed));
  localStorage.setItem("whats-hot-collapsed", isCollapsed ? "1" : "0");
}

const PAGE_SIZE = 25;

function renderRepoTableRow(repo) {
  const safeColor = sanitizeColor(repo.languageColor);
  const dot = safeColor ? `<span class="lang-dot" style="background:${safeColor}"></span> ` : "";
  return `<tr class="table-row">
    <td class="table-rank">${repo.rank}</td>
    <td><a href="${escapeHtml(repo.url)}" target="_blank" rel="noopener">${escapeHtml(repo.name)}</a>${repo.isNew ? ' <span class="new-badge">NEW</span>' : ""}${repo.risingFast ? ' <span class="rising-badge">RISING</span>' : ""}</td>
    <td>${dot}${repo.language ? escapeHtml(repo.language) : ""}</td>
    <td style="text-align:right">${formatNum(repo.stars)}</td>
    <td style="text-align:right">${repo.todayStars ? formatNum(repo.todayStars) : ""}</td>
    <td style="text-align:right">${repo.forks ? formatNum(repo.forks) : ""}</td>
  </tr>`;
}

function getViewMode() {
  return localStorage.getItem("view-mode") || "cards";
}

function buildViewToggle() {
  const mode = getViewMode();
  return `<div class="view-toggle">
    <button class="toggle-btn ${mode === "cards" ? "active" : ""}" data-view="cards" title="Card view">Cards</button>
    <button class="toggle-btn ${mode === "table" ? "active" : ""}" data-view="table" title="Table view">Table</button>
  </div>`;
}

function renderPagedList(repos, container) {
  const mode = getViewMode();
  let shown = 0;
  let observer;

  function showMore() {
    const batch = repos.slice(shown, shown + PAGE_SIZE);
    const existingSentinel = container.querySelector(".scroll-sentinel");
    if (existingSentinel) { if (observer) observer.unobserve(existingSentinel); existingSentinel.remove(); }

    if (mode === "table") {
      let table = container.querySelector(".repo-table");
      if (!table) {
        container.insertAdjacentHTML("beforeend",
          `<table class="repo-table"><thead><tr><th>#</th><th>Repo</th><th>Lang</th><th style="text-align:right">Stars</th><th style="text-align:right">Today</th><th style="text-align:right">Forks</th></tr></thead><tbody></tbody></table>`);
        table = container.querySelector(".repo-table");
      }
      table.querySelector("tbody").insertAdjacentHTML("beforeend", batch.map(renderRepoTableRow).join(""));
    } else {
      container.insertAdjacentHTML("beforeend", batch.map(renderRepoCard).join(""));
    }

    shown += batch.length;
    if (shown < repos.length) {
      const sentinel = document.createElement("div");
      sentinel.className = "scroll-sentinel";
      container.appendChild(sentinel);
      observer = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) showMore();
      }, { rootMargin: "200px" });
      observer.observe(sentinel);
    }
  }
  showMore();
}

function renderHeatmap(availableDates, selectedDate) {
  const dateSet = new Set(availableDates);
  const today = new Date();
  const days = 90;
  const cellSize = 12;
  const gap = 2;
  const step = cellSize + gap;
  const weeks = Math.ceil(days / 7);
  const w = weeks * step + 30;
  const h = 7 * step + 20;

  let cells = "";
  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - days + 1);
  const startDay = startDate.getDay();

  for (let i = 0; i < days; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split("T")[0];
    const dayOfWeek = (startDay + i) % 7;
    const week = Math.floor((startDay + i) / 7);
    const x = week * step;
    const y = dayOfWeek * step;
    const has = dateSet.has(dateStr);
    const isSel = dateStr === selectedDate;
    const fill = isSel ? "var(--accent)" : has ? "var(--green)" : "var(--border)";
    cells += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2" fill="${fill}" data-date="${dateStr}" style="cursor:${has ? "pointer" : "default"}" title="${dateStr}${has ? " (archived)" : ""}"><title>${dateStr}${has ? " ✓" : ""}</title></rect>`;
  }

  const months = [];
  for (let i = 0; i < days; i += 7) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    if (d.getDate() <= 7) {
      const week = Math.floor((startDay + i) / 7);
      months.push(`<text x="${week * step}" y="${7 * step + 12}" font-size="10" fill="var(--text-muted)">${d.toLocaleString("en", { month: "short" })}</text>`);
    }
  }

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="heatmap-svg" role="img" aria-label="Archive coverage heatmap">${cells}${months.join("")}</svg>`;
}

function renderTrendingHeatmap(freqData) {
  if (!freqData?.repos?.length) return "";
  const dateCounts = {};
  for (const r of freqData.repos) {
    for (const d of r.dates || []) {
      dateCounts[d] = (dateCounts[d] || 0) + 1;
    }
  }
  const entries = Object.entries(dateCounts).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 30).reverse();
  if (entries.length < 2) return "";
  const max = Math.max(...entries.map(([, c]) => c));
  const cellW = 18;
  const gap = 3;
  const h = 24;
  const w = entries.length * (cellW + gap) - gap;
  const cells = entries.map(([date, count], i) => {
    const intensity = max > 0 ? count / max : 0;
    const l = 0.92 - intensity * 0.45;
    const c = 0.01 + intensity * 0.14;
    return `<rect x="${i * (cellW + gap)}" y="0" width="${cellW}" height="${h}" rx="3" fill="oklch(${l.toFixed(2)} ${c.toFixed(3)} 25)"><title>${date}: ${count} repos</title></rect>`;
  }).join("");
  return `<div class="trending-heatmap"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily trending activity">${cells}</svg></div>`;
}

// --- ARCHIVE PAGE ---

async function renderArchive() {
  const app = document.getElementById("app");
  const dates = appState.index?.availableDates || [];
  const { params: hashParams } = parseHash();
  const requestedDate = hashParams.get("date");
  const archiveDate =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate :
    dates.length > 0 ? dates[0] : appState.date;

  const secondDate = dates.length > 1 ? dates[1] : archiveDate;
  app.innerHTML = `
    <div class="controls">
      <div class="date-nav">
        <button class="nav-btn" id="prev-day" title="Previous day">&#9664;</button>
        <input type="date" id="archive-date" value="${archiveDate}" max="${new Date().toISOString().split("T")[0]}">
        <button class="nav-btn" id="next-day" title="Next day">&#9654;</button>
      </div>
      <div class="toggle-group">
        <button class="toggle-btn ${appState.period === "daily" ? "active" : ""}" data-period="daily">Daily</button>
        <button class="toggle-btn ${appState.period === "weekly" ? "active" : ""}" data-period="weekly">Weekly</button>
      </div>
      ${buildLanguageSelect(appState.language)}
      ${buildSortSelect("archive-sort-select", "archive-sort")}
      <div class="search-box">
        <input type="text" id="archive-search-input" placeholder="Filter repos..." autocomplete="off">
      </div>
      ${buildExportMenu("export-archive")}
      ${buildViewToggle()}
      ${buildShareButton()}
      <button class="toggle-btn" id="compare-toggle">Compare</button>
      <button class="toggle-btn" id="batch-download-btn" title="Download snapshots as zip">Download</button>
    </div>
    <div id="download-bar" class="compare-bar" style="display:none">
      <span class="text-sm text-secondary">Download range:</span>
      <input type="date" id="dl-from" value="${archiveDate}" max="${new Date().toISOString().split("T")[0]}">
      <span class="text-sm text-muted">to</span>
      <input type="date" id="dl-to" value="${archiveDate}" max="${new Date().toISOString().split("T")[0]}">
      <button class="toggle-btn active" id="run-download">Download ZIP</button>
      <span id="dl-status" class="text-xs text-muted"></span>
    </div>
    <div id="compare-bar" class="compare-bar" style="display:none">
      <span class="text-sm text-secondary">Comparing:</span>
      <input type="date" id="compare-date-a" value="${archiveDate}" max="${new Date().toISOString().split("T")[0]}">
      <span class="text-sm text-muted">vs</span>
      <input type="date" id="compare-date-b" value="${secondDate}" max="${new Date().toISOString().split("T")[0]}">
      <button class="toggle-btn active" id="run-compare">Go</button>
    </div>
    <div id="archive-heatmap" class="heatmap">${renderHeatmap(dates, archiveDate)}</div>
    <div id="archive-date-label" class="date-label">${formatDate(archiveDate)} <span class="date-label-sub">${dates.length > 0 ? `(${dates.indexOf(archiveDate) >= 0 ? dates.length - dates.indexOf(archiveDate) : "?"} of ${dates.length} archived days)` : "(no archives yet)"}</span></div>
    <div id="repo-list" class="repo-list">
      <div class="loading"><div class="spinner"></div> Loading archive...</div>
    </div>
  `;

  const dateInput = document.getElementById("archive-date");

  function shiftDate(direction) {
    const current = dateInput.value;
    const idx = dates.indexOf(current);
    let newDate;

    if (dates.length === 0) {
      const d = new Date(current + "T00:00:00");
      d.setDate(d.getDate() + direction);
      newDate = d.toISOString().split("T")[0];
    } else if (direction === -1) {
      newDate = idx >= 0 && idx < dates.length - 1 ? dates[idx + 1] : dates[dates.length - 1];
    } else {
      newDate = idx > 0 ? dates[idx - 1] : dates[0];
    }

    dateInput.value = newDate;
    document.getElementById("archive-date-label").textContent =
      formatDate(newDate);
    syncHash({ date: newDate });
    loadArchiveData(newDate);
  }

  document.getElementById("prev-day").addEventListener("click", () => shiftDate(-1));
  document.getElementById("next-day").addEventListener("click", () => shiftDate(1));

  document.getElementById("archive-heatmap")?.addEventListener("click", (e) => {
    const rect = e.target.closest("rect[data-date]");
    if (!rect) return;
    const clickedDate = rect.dataset.date;
    if (dates.includes(clickedDate)) {
      dateInput.value = clickedDate;
      document.getElementById("archive-date-label").textContent = formatDate(clickedDate);
      document.getElementById("archive-heatmap").innerHTML = renderHeatmap(dates, clickedDate);
      syncHash({ date: clickedDate });
      loadArchiveData(clickedDate);
    }
  });

  document.querySelectorAll(".toggle-btn[data-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.period = btn.dataset.period;
      syncHash({ date: dateInput.value });
      renderArchive();
    });
  });
  document.getElementById("lang-select")?.addEventListener("change", (e) => {
    appState.language = e.target.value;
    syncHash({ date: dateInput.value });
    loadArchiveData(dateInput.value);
  });
  document.getElementById("archive-sort-select")?.addEventListener("change", (e) => {
    localStorage.setItem("archive-sort", e.target.value);
    sortArchiveRepos(e.target.value);
  });
  document.getElementById("archive-search-input")?.addEventListener("input", (e) => {
    filterArchiveRepos(e.target.value);
  });
  document.getElementById("export-archive-csv")?.addEventListener("click", () => exportRepos(currentArchiveRepos, "csv", "archive"));
  document.getElementById("export-archive-json")?.addEventListener("click", () => exportRepos(currentArchiveRepos, "json", "archive"));
  document.querySelector("#app .share-btn")?.addEventListener("click", (e) => shareCurrentView(e.target));
  dateInput.addEventListener("change", (e) => {
    document.getElementById("archive-date-label").textContent = formatDate(
      e.target.value
    );
    syncHash({ date: e.target.value });
    loadArchiveData(e.target.value);
  });

  document.getElementById("compare-toggle").addEventListener("click", () => {
    const bar = document.getElementById("compare-bar");
    const visible = bar.style.display !== "none";
    bar.style.display = visible ? "none" : "flex";
    document.getElementById("compare-toggle").classList.toggle("active", !visible);
    if (visible) {
      document.getElementById("archive-date-label").style.display = "";
      loadArchiveData(dateInput.value);
    }
  });

  document.getElementById("batch-download-btn")?.addEventListener("click", () => {
    const bar = document.getElementById("download-bar");
    const visible = bar.style.display !== "none";
    bar.style.display = visible ? "none" : "flex";
    document.getElementById("batch-download-btn").classList.toggle("active", !visible);
  });

  document.getElementById("run-download")?.addEventListener("click", async () => {
    const from = document.getElementById("dl-from").value;
    const to = document.getElementById("dl-to").value;
    const status = document.getElementById("dl-status");
    if (!from || !to || from > to) { status.textContent = "Invalid range"; return; }

    const daysDiff = (new Date(to) - new Date(from)) / 86400000;
    if (daysDiff > 90) { status.textContent = "Max 90 days"; return; }

    status.textContent = "Fetching...";
    const data = await fetchJSON(`${API}/archive?from=${from}&to=${to}&period=${appState.period}&lang=${appState.language}`);
    if (!data?.snapshots?.length) { status.textContent = "No data in range"; return; }

    status.textContent = `Building zip (${data.snapshots.length} files)...`;
    const files = data.snapshots.map((s) => ({
      name: `${s.date || "unknown"}-${appState.period}-${appState.language || "all"}.json`,
      content: JSON.stringify(s, null, 2),
    }));

    const blob = buildZip(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `snacklist-archive-${from}-to-${to}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    status.textContent = "Downloaded!";
    setTimeout(() => { status.textContent = ""; }, 2000);
  });

  document.getElementById("run-compare").addEventListener("click", () => loadCompareData());

  async function loadCompareData() {
    const dateA = document.getElementById("compare-date-a").value;
    const dateB = document.getElementById("compare-date-b").value;
    const container = document.getElementById("repo-list");
    const label = document.getElementById("archive-date-label");
    label.style.display = "none";
    container.innerHTML = `<div class="loading"><div class="spinner"></div> Comparing...</div>`;

    const [dataA, dataB] = await Promise.all([
      fetchJSON(`${API}/trending?period=${appState.period}&lang=${appState.language}&date=${dateA}`),
      fetchJSON(`${API}/trending?period=${appState.period}&lang=${appState.language}&date=${dateB}`),
    ]);

    const reposA = dataA?.repos || [];
    const reposB = dataB?.repos || [];
    const namesA = new Set(reposA.map((r) => r.name));
    const namesB = new Set(reposB.map((r) => r.name));
    const onlyA = reposA.filter((r) => !namesB.has(r.name));
    const onlyB = reposB.filter((r) => !namesA.has(r.name));
    const shared = reposA.filter((r) => namesB.has(r.name));

    container.innerHTML = `
      <div class="compare-summary">
        <strong>${formatDate(dateA)}</strong> vs <strong>${formatDate(dateB)}</strong>
        &middot; ${shared.length} shared &middot;
        <span class="diff-added">+${onlyA.length} only in ${dateA}</span> &middot;
        <span class="diff-removed">+${onlyB.length} only in ${dateB}</span>
        <button class="btn-small controls-spacer-btn" id="export-diff-csv">Export CSV</button>
      </div>
      ${shared.length > 0 ? `<h4 class="diff-section-title">Shared (${shared.length})</h4>${shared.map(renderRepoCard).join("")}` : ""}
      ${onlyA.length > 0 ? `<h4 class="diff-section-title diff-added">Only on ${formatDate(dateA)} (${onlyA.length})</h4>${onlyA.map(renderRepoCard).join("")}` : ""}
      ${onlyB.length > 0 ? `<h4 class="diff-section-title diff-removed">Only on ${formatDate(dateB)} (${onlyB.length})</h4>${onlyB.map(renderRepoCard).join("")}` : ""}
      ${reposA.length === 0 && reposB.length === 0 ? '<div class="empty-state"><h3>No data for either date</h3></div>' : ""}
    `;

    document.getElementById("export-diff-csv")?.addEventListener("click", () => {
      const csvEsc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
      const header = "Category,Name,Language,Stars,Today Stars,Rank";
      const rows = [header];
      for (const r of shared) rows.push(`Shared,${csvEsc(r.name)},${csvEsc(r.language)},${r.stars},${r.todayStars || 0},${r.rank}`);
      for (const r of onlyA) rows.push(`Only ${dateA},${csvEsc(r.name)},${csvEsc(r.language)},${r.stars},${r.todayStars || 0},${r.rank}`);
      for (const r of onlyB) rows.push(`Only ${dateB},${csvEsc(r.name)},${csvEsc(r.language)},${r.stars},${r.todayStars || 0},${r.rank}`);
      const blob = new Blob([rows.join("\n")], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `diff-${dateA}-vs-${dateB}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  let touchStartX = 0;
  let touchStartY = 0;
  const repoList = document.getElementById("repo-list");
  repoList.addEventListener("touchstart", (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  repoList.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
      shiftDate(dx < 0 ? -1 : 1);
    }
  }, { passive: true });

  await loadArchiveData(archiveDate);
}

let currentArchiveRepos = [];

function renderRepoCountSparkline(freqRepos, availDates, currentDate) {
  if (!freqRepos?.length || !availDates?.length) return "";
  const sorted = [...availDates].sort();
  const last30 = sorted.slice(-30);
  if (last30.length < 2) return "";
  const countMap = {};
  for (const d of last30) countMap[d] = 0;
  for (const r of freqRepos) {
    if (!r.dates) continue;
    for (const d of r.dates) { if (countMap[d] != null) countMap[d]++; }
  }
  const values = last30.map((d) => countMap[d]);
  const max = Math.max(...values) || 1;
  const w = 200, h = 32;
  const step = w / (values.length - 1);
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(" ");
  const curIdx = last30.indexOf(currentDate);
  const dot = curIdx >= 0 ? `<circle cx="${(curIdx * step).toFixed(1)}" cy="${(h - 2 - (values[curIdx] / max) * (h - 4)).toFixed(1)}" r="3" fill="var(--accent)"/>` : "";
  return `<div class="archive-count-sparkline"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="max-width:100%;height:auto" aria-label="Repo count trend (last 30 days)"><polyline points="${points}" fill="none" stroke="var(--green)" stroke-width="1.5" stroke-linejoin="round"/>${dot}</svg><span class="sparkline-label">Repos/day (30d)</span></div>`;
}

async function loadArchiveData(date) {
  const container = document.getElementById("repo-list");
  container.innerHTML = renderSkeletonCards(5);

  const dates = appState.index?.availableDates || [];
  const idx = dates.indexOf(date);
  const prevDate = idx >= 0 && idx < dates.length - 1 ? dates[idx + 1] : null;

  const fetches = [
    fetchJSON(`${API}/trending?period=${appState.period}&lang=${appState.language}&date=${date}`),
    fetchJSON(`${API}/analytics?type=frequency`),
  ];
  if (prevDate) {
    fetches.push(fetchJSON(`${API}/trending?period=${appState.period}&lang=${appState.language}&date=${prevDate}`));
  }
  const [data, freqData, prevData] = await Promise.all(fetches);

  if (!data?.repos?.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No data for ${formatDate(date)}</h3>
        <p>No snapshot was captured for this date. Try navigating to a different day.</p>
      </div>
    `;
    return;
  }

  let diffHtml = "";
  if (prevData?.repos?.length) {
    const prevNames = new Set(prevData.repos.map((r) => r.name));
    const currNames = new Set(data.repos.map((r) => r.name));
    const entered = data.repos.filter((r) => !prevNames.has(r.name)).length;
    const exited = prevData.repos.filter((r) => !currNames.has(r.name)).length;
    if (entered > 0 || exited > 0) {
      const parts = [];
      if (entered > 0) parts.push(`<span class="diff-added">+${entered} new</span>`);
      if (exited > 0) parts.push(`<span class="diff-removed">-${exited} dropped</span>`);
      diffHtml = ` &middot; ${parts.join(" ")} vs ${formatDate(prevDate)}`;
    }
  }

  const prevNameSet = prevData?.repos?.length ? new Set(prevData.repos.map((r) => r.name)) : null;
  const reposWithNew = prevNameSet
    ? data.repos.map((r) => ({ ...r, isNew: !prevNameSet.has(r.name) }))
    : data.repos;
  currentArchiveRepos = reposWithNew;

  const totalStars = data.repos.reduce((s, r) => s + (r.stars || 0), 0);
  const totalDelta = data.repos.reduce((s, r) => s + (r.todayStars || 0), 0);

  container.innerHTML = `
    <div class="archive-stats">
      <span>&#9733; ${formatNum(totalStars)} total stars</span>
      ${totalDelta > 0 ? `<span class="diff-added">&#9650; ${formatNum(totalDelta)} today</span>` : ""}
      <span>${data.repos.length} repos</span>
    </div>
    ${renderLangMiniBar(data.repos)}
    ${renderRepoCountSparkline(freqData?.repos, dates, date)}
    <p class="archive-caption">
      Captured ${data.fetchedAt ? `${new Date(data.fetchedAt).toLocaleString()} (${timeAgo(data.fetchedAt)})` : date}${diffHtml}
    </p>
    <div id="archive-cards"></div>
  `;
  const archiveSavedSort = localStorage.getItem("archive-sort") || "rank";
  if (archiveSavedSort !== "rank") sortArchiveRepos(archiveSavedSort);
  else renderPagedList(reposWithNew, document.getElementById("archive-cards"));
}

function sortArchiveRepos(sortBy) {
  const sorted = [...currentArchiveRepos];
  switch (sortBy) {
    case "stars": sorted.sort((a, b) => b.stars - a.stars); break;
    case "delta": sorted.sort((a, b) => (b.todayStars || 0) - (a.todayStars || 0)); break;
    case "name": sorted.sort((a, b) => a.name.localeCompare(b.name)); break;
    default: sorted.sort((a, b) => a.rank - b.rank);
  }
  const container = document.getElementById("archive-cards") || document.getElementById("repo-list");
  renderPagedList(sorted, container);
}

function filterArchiveRepos(query) {
  const container = document.getElementById("archive-cards") || document.getElementById("repo-list");
  if (!query.trim()) {
    renderPagedList(currentArchiveRepos, container);
    return;
  }
  const q = query.toLowerCase();
  const filtered = currentArchiveRepos.filter(
    (r) =>
      r.name.toLowerCase().includes(q) ||
      (r.description && r.description.toLowerCase().includes(q)) ||
      (r.language && r.language.toLowerCase().includes(q))
  );
  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state"><h3>No matches for "${escapeHtml(query)}"</h3></div>`;
    return;
  }
  renderPagedList(filtered, container);
}

// --- ANALYTICS PAGE ---

async function renderAnalytics() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="analytics-skeleton" aria-hidden="true">
      <div class="skeleton-highlights">${Array.from({ length: 4 }, () => '<div class="skeleton-highlight skeleton-pulse"></div>').join("")}</div>
      ${Array.from({ length: 3 }, () => '<div class="skeleton-section"><div class="skeleton-line skeleton-pulse" style="width:25%;height:16px;margin-bottom:12px"></div><div class="skeleton-line skeleton-pulse" style="width:100%;height:120px"></div></div>').join("")}
    </div>`;

  const [frequency, streaks, langTrends, todayData, health] = await Promise.all([
    fetchJSON(`${API}/analytics?type=frequency`),
    fetchJSON(`${API}/analytics?type=streaks`),
    fetchJSON(`${API}/analytics?type=language-trends`),
    fetchJSON(`${API}/trending?period=daily&lang=all`),
    fetchJSON(`${API}/health`),
  ]);

  if (!frequency && !streaks && !langTrends && !todayData) {
    app.innerHTML = `
      <div class="empty-state">
        <h3>No analytics yet</h3>
        <p>Analytics will be computed after enough data is collected. Run the scraper first.</p>
      </div>
    `;
    return;
  }

  const maxCount = frequency?.repos?.[0]?.count || 1;
  const highlights = buildHighlights(todayData);
  const availDates = appState.index?.availableDates || [];
  const sortedAvail = availDates.length ? [...availDates].sort() : [];
  const defaultFrom = sortedAvail.length ? sortedAvail[Math.max(0, sortedAvail.length - 90)] : "";
  const defaultTo = sortedAvail.length ? sortedAvail[sortedAvail.length - 1] : "";

  app.innerHTML = `
    ${highlights}
    <div class="date-range-filter">
      <label>Date Range:</label>
      <input type="date" id="analytics-from" value="${defaultFrom}"${defaultFrom ? ` min="${sortedAvail[0]}" max="${defaultTo}"` : ""}>
      <span>to</span>
      <input type="date" id="analytics-to" value="${defaultTo}"${defaultTo ? ` min="${sortedAvail[0]}" max="${defaultTo}"` : ""}>
      <button id="analytics-range-apply" class="btn-small">Apply</button>
      <button id="analytics-range-reset" class="btn-small btn-muted">Reset</button>
      <span class="range-presets">
        <button class="btn-small btn-muted range-preset" data-days="7">7d</button>
        <button class="btn-small btn-muted range-preset" data-days="30">30d</button>
        <button class="btn-small btn-muted range-preset" data-days="90">90d</button>
        <button class="btn-small btn-muted range-preset" data-days="0">All</button>
      </span>
      <span class="controls-spacer"></span>
      <button id="export-freq-csv" class="btn-small btn-muted">Export Frequency CSV</button>
      <button id="export-streaks-csv" class="btn-small btn-muted">Export Streaks CSV</button>
    </div>
    <div class="analytics-grid">
      <div class="analytics-card full-width">
        <h3 id="freq-title">Hall of Fame — Most Frequently Trending (90d)</h3>
        <div class="search-box freq-search">
          <input type="text" id="freq-search" placeholder="Search repos..." autocomplete="off">
        </div>
        <div id="freq-list">
          ${renderFrequencyList(frequency?.repos || [], maxCount, appState.index?.availableDates)}
        </div>
      </div>

      <div class="analytics-card">
        <h3>Current Streaks</h3>
        ${
          (streaks?.current || []).length
            ? streaks.current
                .slice(0, 15)
                .map(
                  (s) => `
              <div class="streak-row">
                <a href="https://github.com/${escapeHtml(s.name)}" target="_blank" rel="noopener">${escapeHtml(s.name)}</a>
                <span class="streak-badge">${s.streak} days</span>
              </div>
            `
                )
                .join("")
            : `<p class="empty-msg">No active streaks yet</p>`
        }
      </div>

      <div class="analytics-card">
        <h3>All-Time Longest Streaks</h3>
        ${
          (streaks?.allTime || []).length
            ? streaks.allTime
                .slice(0, 15)
                .map(
                  (s) => `
              <div class="streak-row">
                <div>
                  <a href="https://github.com/${escapeHtml(s.name)}" target="_blank" rel="noopener">${escapeHtml(s.name)}</a>
                  <div class="text-xs text-muted">${s.from} — ${s.to}</div>
                </div>
                <span class="streak-badge">${s.longestStreak} days</span>
              </div>
            `
                )
                .join("")
            : `<p class="empty-msg">Not enough data yet</p>`
        }
      </div>

      <div class="analytics-card full-width">
        <h3>Top Newcomers (last 7 days)</h3>
        <div id="newcomers-section">${renderNewcomers(frequency?.repos || [])}</div>
      </div>

      <div class="analytics-card full-width">
        <h3>Most Improved (star growth since first archive)</h3>
        <div id="improved-section">${renderMostImproved(frequency?.repos || [])}</div>
      </div>

      <div class="analytics-card full-width">
        <h3>Weekly Digest</h3>
        <div id="digest-section">${renderWeeklyDigest(frequency?.repos || [], appState.index?.availableDates || [])}</div>
      </div>

      <div class="analytics-card full-width">
        <h3>Language Distribution (90d)</h3>
        <div id="lang-chart">
          ${renderLanguageChart(langTrends, { ...langTrends?.colors, ...buildLangColorMap(todayData, frequency) })}
        </div>
      </div>

      <div class="analytics-card full-width">
        <h3>Language Trends Over Time</h3>
        ${renderLangTrendLines(langTrends, { ...langTrends?.colors, ...buildLangColorMap(todayData, frequency) })}
      </div>

      <div class="analytics-card full-width">
        <h3>Top Contributors (today's trending)</h3>
        ${renderContributorLeaderboard(todayData)}
      </div>

      <div class="analytics-card full-width">
        <h3>Scraper Health</h3>
        ${renderHealthDashboard(health)}
      </div>
    </div>
  `;

  const allFreqRepos = frequency?.repos || [];

  function applyDateRange(from, to) {
    const rangedRepos = filterReposByDateRange(allFreqRepos, from, to);
    const rangedMax = rangedRepos[0]?.count || 1;
    const rangedDates = sortedAvail.filter((d) => d >= from && d <= to);
    const rangedStreaks = filterStreaksByDateRange(streaks, from, to);

    document.getElementById("freq-list").innerHTML = renderFrequencyList(rangedRepos, rangedMax, rangedDates);

    const currentEl = document.querySelector(".analytics-card:nth-child(2)");
    if (currentEl) {
      const streakHtml = (rangedStreaks?.current || []).length
        ? rangedStreaks.current.slice(0, 15).map((s) => `
            <div class="streak-row">
              <a href="https://github.com/${escapeHtml(s.name)}" target="_blank" rel="noopener">${escapeHtml(s.name)}</a>
              <span class="streak-badge">${s.streak} days</span>
            </div>`).join("")
        : `<p class="empty-msg">No active streaks in range</p>`;
      currentEl.innerHTML = `<h3>Current Streaks</h3>${streakHtml}`;
    }

    const allTimeEl = document.querySelector(".analytics-card:nth-child(3)");
    if (allTimeEl) {
      const allTimeHtml = (rangedStreaks?.allTime || []).length
        ? rangedStreaks.allTime.slice(0, 15).map((s) => `
            <div class="streak-row">
              <div>
                <a href="https://github.com/${escapeHtml(s.name)}" target="_blank" rel="noopener">${escapeHtml(s.name)}</a>
                <div class="text-xs text-muted">${s.from} — ${s.to}</div>
              </div>
              <span class="streak-badge">${s.longestStreak} days</span>
            </div>`).join("")
        : `<p class="empty-msg">No streaks in range</p>`;
      allTimeEl.innerHTML = `<h3>All-Time Longest Streaks</h3>${allTimeHtml}`;
    }

    const newcomersEl = document.getElementById("newcomers-section");
    if (newcomersEl) newcomersEl.innerHTML = renderNewcomers(rangedRepos);

    const improvedEl = document.getElementById("improved-section");
    if (improvedEl) improvedEl.innerHTML = renderMostImproved(rangedRepos);

    const digestEl = document.getElementById("digest-section");
    if (digestEl) digestEl.innerHTML = renderWeeklyDigest(rangedRepos, rangedDates);

    const label = document.getElementById("freq-title");
    if (label) label.textContent = `Hall of Fame — Most Frequently Trending (${from} to ${to})`;
  }

  document.getElementById("analytics-range-apply")?.addEventListener("click", () => {
    const from = document.getElementById("analytics-from").value;
    const to = document.getElementById("analytics-to").value;
    if (from && to && from <= to) applyDateRange(from, to);
  });

  document.getElementById("analytics-range-reset")?.addEventListener("click", () => {
    document.getElementById("analytics-from").value = defaultFrom;
    document.getElementById("analytics-to").value = defaultTo;
    const max = allFreqRepos[0]?.count || 1;
    document.getElementById("freq-list").innerHTML = renderFrequencyList(allFreqRepos, max, sortedAvail);
    const label = document.getElementById("freq-title");
    if (label) label.textContent = "Hall of Fame — Most Frequently Trending (90d)";
  });

  document.querySelectorAll(".range-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      const days = parseInt(btn.dataset.days, 10);
      const fromEl = document.getElementById("analytics-from");
      const toEl = document.getElementById("analytics-to");
      if (days === 0) {
        fromEl.value = defaultFrom;
        toEl.value = defaultTo;
        document.getElementById("analytics-range-reset")?.click();
      } else {
        toEl.value = defaultTo;
        const d = new Date(defaultTo);
        d.setDate(d.getDate() - days + 1);
        fromEl.value = d.toISOString().split("T")[0];
        document.getElementById("analytics-range-apply")?.click();
      }
    });
  });

  document.getElementById("freq-search")?.addEventListener("input", (e) => {
    const from = document.getElementById("analytics-from").value;
    const to = document.getElementById("analytics-to").value;
    const baseRepos = (from && to && from <= to) ? filterReposByDateRange(allFreqRepos, from, to) : allFreqRepos;
    const q = e.target.value.toLowerCase();
    const filtered = q
      ? baseRepos.filter((r) => r.name.toLowerCase().includes(q))
      : baseRepos;
    const max = filtered[0]?.count || baseRepos[0]?.count || 1;
    const dates = (from && to && from <= to) ? sortedAvail.filter((d) => d >= from && d <= to) : sortedAvail;
    document.getElementById("freq-list").innerHTML = renderFrequencyList(
      filtered.slice(0, 20),
      max,
      dates
    );
  });

  document.getElementById("export-freq-csv")?.addEventListener("click", () => {
    const from = document.getElementById("analytics-from").value;
    const to = document.getElementById("analytics-to").value;
    const repos = (from && to && from <= to) ? filterReposByDateRange(allFreqRepos, from, to) : allFreqRepos;
    const csvEsc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
    const rows = ["Name,Language,Description,Count,First Seen,Last Seen"];
    for (const r of repos) rows.push(`${csvEsc(r.name)},${csvEsc(r.language)},${csvEsc(r.description)},${r.count},${r.firstSeen},${r.lastSeen}`);
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `frequency-${from || "all"}-to-${to || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("export-streaks-csv")?.addEventListener("click", () => {
    const from = document.getElementById("analytics-from").value;
    const to = document.getElementById("analytics-to").value;
    const rangedStreaks = (from && to && from <= to) ? filterStreaksByDateRange(streaks, from, to) : streaks;
    const csvEsc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
    const rows = ["Type,Name,Streak Days,From,To"];
    for (const s of rangedStreaks?.current || []) rows.push(`Current,${csvEsc(s.name)},${s.streak},${s.from || ""},${s.to || ""}`);
    for (const s of rangedStreaks?.allTime || []) rows.push(`All-Time,${csvEsc(s.name)},${s.longestStreak},${s.from},${s.to}`);
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `streaks-${from || "all"}-to-${to || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

function filterReposByDateRange(repos, from, to) {
  return repos
    .map((r) => {
      if (!r.dates) return null;
      const filtered = r.dates.filter((d) => d >= from && d <= to);
      if (!filtered.length) return null;
      return { ...r, dates: filtered, count: filtered.length, firstSeen: filtered[0], lastSeen: filtered[filtered.length - 1] };
    })
    .filter(Boolean)
    .sort((a, b) => b.count - a.count);
}

function filterStreaksByDateRange(streaks, from, to) {
  if (!streaks) return streaks;
  const filterList = (list) =>
    (list || []).filter(
      (s) => (s.from || s.firstSeen || "") <= to && (s.to || s.lastSeen || "") >= from
    );
  return { current: filterList(streaks.current), allTime: filterList(streaks.allTime) };
}

function buildHighlights(todayData) {
  if (!todayData?.repos?.length) return "";
  const repos = todayData.repos;

  const hottest = repos.reduce((a, b) =>
    (b.todayStars || 0) > (a.todayStars || 0) ? b : a
  );
  const mostStarred = repos.reduce((a, b) => (b.stars > a.stars ? b : a));
  const langs = new Set(repos.filter((r) => r.language).map((r) => r.language));
  const totalStarsToday = repos.reduce((s, r) => s + (r.todayStars || 0), 0);

  return `
    <div class="highlights">
      <div class="highlight-card">
        <div class="highlight-label">Hottest Today</div>
        <div class="highlight-value"><a href="${escapeHtml(hottest.url)}" target="_blank" rel="noopener">${escapeHtml(hottest.name)}</a></div>
        <div class="highlight-sub">+${formatNum(hottest.todayStars)} stars</div>
      </div>
      <div class="highlight-card">
        <div class="highlight-label">Most Starred</div>
        <div class="highlight-value"><a href="${escapeHtml(mostStarred.url)}" target="_blank" rel="noopener">${escapeHtml(mostStarred.name)}</a></div>
        <div class="highlight-sub">${formatNum(mostStarred.stars)} total stars</div>
      </div>
      <div class="highlight-card">
        <div class="highlight-label">Languages Today</div>
        <div class="highlight-value">${langs.size}</div>
        <div class="highlight-sub">${[...langs].slice(0, 4).join(", ")}${langs.size > 4 ? "..." : ""}</div>
      </div>
      <div class="highlight-card">
        <div class="highlight-label">Stars Gained Today</div>
        <div class="highlight-value">${formatNum(totalStarsToday)}</div>
        <div class="highlight-sub">across ${repos.length} repos</div>
      </div>
    </div>
  `;
}

function getISOWeek(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const yearStart = new Date(d.getFullYear(), 0, 4);
  const weekNum = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

function renderWeeklyDigest(repos, availableDates) {
  if (!repos.length || !availableDates.length) return `<p class="empty-msg">Not enough data yet</p>`;

  const weekMap = new Map();
  for (const r of repos) {
    if (!r.dates) continue;
    for (const d of r.dates) {
      const wk = getISOWeek(d);
      if (!weekMap.has(wk)) weekMap.set(wk, { repos: new Set(), langs: new Set(), top: null, topCount: 0, dates: new Set() });
      const w = weekMap.get(wk);
      w.repos.add(r.name);
      w.dates.add(d);
      if (r.language) w.langs.add(r.language);
    }
  }

  for (const r of repos) {
    if (!r.dates) continue;
    for (const d of r.dates) {
      const wk = getISOWeek(d);
      const w = weekMap.get(wk);
      const countInWeek = r.dates.filter((dd) => getISOWeek(dd) === wk).length;
      if (countInWeek > w.topCount) { w.topCount = countInWeek; w.top = r.name; }
    }
  }

  const weeks = [...weekMap.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);

  if (!weeks.length) return `<p class="empty-msg">Not enough data yet</p>`;

  return `<div class="weekly-digest">${weeks.map(([wk, w]) => `
    <div class="digest-row">
      <div class="digest-week">${wk}</div>
      <div class="digest-info">
        <div class="text-sm"><strong>${w.repos.size}</strong> repos &middot; <strong>${w.langs.size}</strong> langs &middot; ${w.dates.size} day${w.dates.size !== 1 ? "s" : ""} archived</div>
        ${w.top ? `<div class="text-xs text-muted">Top: <a href="#/repo?name=${encodeURIComponent(w.top)}">${escapeHtml(w.top)}</a></div>` : ""}
      </div>
    </div>
  `).join("")}</div>`;
}

function renderNewcomers(repos) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 7);
  const cutoffStr = cutoff.toISOString().split("T")[0];
  const newcomers = repos
    .filter((r) => r.firstSeen >= cutoffStr)
    .sort((a, b) => b.firstSeen > a.firstSeen ? 1 : b.firstSeen < a.firstSeen ? -1 : b.count - a.count)
    .slice(0, 15);

  if (!newcomers.length) return `<p class="empty-msg">No new repos in the last 7 days</p>`;

  return newcomers.map((r) => `
    <div class="streak-row">
      <div class="newcomer-info">
        <a href="https://github.com/${escapeHtml(r.name)}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>
        ${r.language ? `<span class="freq-lang">${escapeHtml(r.language)}</span>` : ""}
        ${r.description ? `<div class="freq-desc">${escapeHtml(r.description)}</div>` : ""}
      </div>
      <div class="newcomer-stat">
        <span class="streak-badge newcomer-badge">${r.count}d</span>
        <div class="text-xs text-muted">since ${r.firstSeen}</div>
      </div>
    </div>
  `).join("");
}

function renderContributorLeaderboard(todayData) {
  if (!todayData?.repos?.length) return `<p class="empty-msg">No data yet</p>`;

  const contribMap = new Map();
  for (const r of todayData.repos) {
    for (const u of r.builtBy || []) {
      const existing = contribMap.get(u.username) || { username: u.username, avatar: u.avatar, repos: [] };
      existing.repos.push(r.name);
      contribMap.set(u.username, existing);
    }
  }

  const sorted = [...contribMap.values()].sort((a, b) => b.repos.length - a.repos.length).slice(0, 20);
  if (!sorted.length) return `<p class="empty-msg">No contributor data available</p>`;

  const maxCount = sorted[0].repos.length;
  return `<div class="contributor-list">${sorted.map((c, i) => `
    <div class="contributor-row">
      <span class="freq-rank">${i + 1}</span>
      <img data-src="${escapeHtml(c.avatar)}${c.avatar.includes('?') ? '&' : '?'}s=32" alt="${escapeHtml(c.username)}" class="lazy-img contributor-avatar">
      <div class="contributor-info">
        <a href="https://github.com/${escapeHtml(c.username)}" target="_blank" rel="noopener">${escapeHtml(c.username)}</a>
        <div class="freq-bar" style="width:${(c.repos.length / maxCount) * 100}%"></div>
      </div>
      <span class="contributor-count">${c.repos.length} repo${c.repos.length !== 1 ? "s" : ""}</span>
    </div>
  `).join("")}</div>`;
}

function renderHealthDashboard(health) {
  if (!health?.lastScrape) return `<p class="empty-msg">No scraper data available yet. Health data is uploaded after each scrape run.</p>`;

  const scrapeTime = new Date(health.lastScrape);
  const hoursAgo = ((Date.now() - scrapeTime.getTime()) / 3600000).toFixed(1);
  const statusClass = hoursAgo > 24 ? "stale-error" : hoursAgo > 13 ? "stale-warn" : "";

  return `<div class="health-grid">
    <div class="health-stat">
      <span class="health-label">Last Scrape</span>
      <span class="health-value ${statusClass}">${scrapeTime.toLocaleString()}</span>
      <span class="health-sub">${hoursAgo}h ago</span>
    </div>
    <div class="health-stat">
      <span class="health-label">Duration</span>
      <span class="health-value">${health.durationSeconds}s</span>
    </div>
    <div class="health-stat">
      <span class="health-label">Snapshots</span>
      <span class="health-value">${health.successSnapshots} <span class="diff-added">ok</span>${health.failedSnapshots > 0 ? ` / ${health.failedSnapshots} <span class="diff-removed">empty</span>` : ""}</span>
    </div>
    <div class="health-stat">
      <span class="health-label">Languages Scraped</span>
      <span class="health-value">${health.languages?.length || 0}</span>
      <span class="health-sub">${(health.languages || []).slice(0, 8).join(", ")}${health.languages?.length > 8 ? "..." : ""}</span>
    </div>
    <div class="health-stat">
      <span class="health-label">Status</span>
      <span class="health-value diff-added">&#9679; ${health.status}</span>
    </div>
  </div>`;
}

function renderMostImproved(repos) {
  const improved = repos
    .filter((r) => r.firstStars != null && r.latestStars != null && r.latestStars > r.firstStars)
    .map((r) => ({ ...r, growth: r.latestStars - r.firstStars }))
    .sort((a, b) => b.growth - a.growth)
    .slice(0, 10);

  if (!improved.length) return `<p class="empty-msg">Not enough data yet</p>`;

  const maxGrowth = improved[0].growth;
  return improved.map((r) => {
    const pct = ((r.growth / maxGrowth) * 100).toFixed(1);
    return `<div class="improved-row">
      <div class="improved-info">
        <a href="#/repo?name=${encodeURIComponent(r.name)}">${escapeHtml(r.name)}</a>
        ${r.language ? `<span class="freq-lang">${escapeHtml(r.language)}</span>` : ""}
      </div>
      <div class="improved-bar-track"><div class="improved-bar-fill" style="width:${pct}%"></div></div>
      <span class="improved-delta">+${formatNum(r.growth)}</span>
      <span class="text-xs text-muted">${formatNum(r.firstStars)} &rarr; ${formatNum(r.latestStars)}</span>
    </div>`;
  }).join("");
}

function renderSparkline(dates, allDates, opts = {}) {
  if (!dates?.length || !allDates?.length) return "";
  const dateSet = new Set(dates);
  const w = opts.width || 80;
  const h = opts.height || 20;
  const sw = opts.strokeWidth || 1.5;
  const total = allDates.length;
  if (total < 2) return "";
  const step = w / (total - 1);
  const points = allDates.map((d, i) => ({ x: i * step, y: dateSet.has(d) ? 4 : h - 2, date: d, active: dateSet.has(d) }));
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y}`).join(" ");
  const hitW = Math.max(step, 4);
  const hits = points.map((p) => `<rect x="${(p.x - hitW / 2).toFixed(1)}" y="0" width="${hitW.toFixed(1)}" height="${h}" fill="transparent" style="cursor:default"><title>${p.date}${p.active ? " (trending)" : ""}</title></rect>`).join("");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle;${opts.style || ""}" aria-hidden="true">
    <path d="${path}" fill="none" stroke="var(--green)" stroke-width="${sw}" stroke-linejoin="round"/>
    ${hits}
  </svg>`;
}

function renderFrequencyList(repos, maxCount, allDates) {
  if (!repos.length)
    return `<p class="text-muted">No matches</p>`;
  const sortedDates = allDates ? [...allDates].sort() : [];
  return repos
    .slice(0, 20)
    .map(
      (r, i) => `
    <div class="freq-row">
      <span class="freq-rank">${i + 1}</span>
      <div class="freq-info">
        <div><a href="https://github.com/${escapeHtml(r.name)}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>
        ${r.language ? `<span class="freq-lang">${escapeHtml(r.language)}</span>` : ""}</div>
        ${r.description ? `<div class="freq-desc">${escapeHtml(r.description)}</div>` : ""}
        <div class="freq-bar" style="width:${(r.count / maxCount) * 100}%"></div>
      </div>
      <div class="freq-stat">
        ${renderSparkline(r.dates, sortedDates)}
        <span class="freq-count">${r.count}d</span>
        <div class="text-xs text-muted">${r.firstSeen === r.lastSeen ? r.firstSeen : `${r.firstSeen} — ${r.lastSeen}`}</div>
      </div>
    </div>
  `
    )
    .join("");
}

function buildLangColorMap(...dataSources) {
  const map = {};
  for (const source of dataSources) {
    const repos = source?.repos || [];
    for (const r of repos) {
      if (r.language && r.languageColor && !map[r.language]) {
        map[r.language] = r.languageColor;
      }
    }
  }
  return map;
}

function langColor(lang, colorMap) {
  const safe = sanitizeColor(colorMap[lang]);
  return safe || `hsl(${[...lang].reduce((h, c) => h + c.charCodeAt(0), 0) % 360}, 55%, 55%)`;
}

function renderLangSparkline(entries, color) {
  if (!entries || entries.length < 2) return "";
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map((e) => e.count);
  const max = Math.max(...values) || 1;
  const w = 60, h = 20;
  const step = w / (values.length - 1);
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * h).toFixed(1)}`).join(" ");
  const hitW = Math.max(step, 4);
  const hits = sorted.map((e, i) => `<rect x="${(i * step - hitW / 2).toFixed(1)}" y="0" width="${hitW.toFixed(1)}" height="${h}" fill="transparent" style="cursor:default"><title>${e.date}: ${e.count} repo${e.count !== 1 ? "s" : ""}</title></rect>`).join("");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="lang-sparkline"><polyline points="${points}" fill="none" stroke="${escapeHtml(color)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>${hits}</svg>`;
}

function renderLangTrendLines(langTrends, colorMap) {
  if (!langTrends?.trends) return `<p class="empty-msg">No language trend data yet</p>`;
  const totals = {};
  for (const [lang, entries] of Object.entries(langTrends.trends)) {
    totals[lang] = entries.reduce((s, e) => s + e.count, 0);
  }
  const top5 = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l);
  if (!top5.length) return `<p class="empty-msg">No language trend data yet</p>`;

  const allDates = [...new Set(top5.flatMap((l) => (langTrends.trends[l] || []).map((e) => e.date)))].sort();
  if (allDates.length < 2) return `<p class="empty-msg">Not enough data points</p>`;

  const w = 600, h = 200, pad = { top: 10, right: 10, bottom: 24, left: 32 };
  const cw = w - pad.left - pad.right;
  const ch = h - pad.top - pad.bottom;

  let maxCount = 0;
  const seriesMap = {};
  for (const lang of top5) {
    const dateMap = new Map((langTrends.trends[lang] || []).map((e) => [e.date, e.count]));
    const series = allDates.map((d) => dateMap.get(d) || 0);
    seriesMap[lang] = series;
    maxCount = Math.max(maxCount, ...series);
  }
  if (maxCount === 0) return `<p class="empty-msg">No data</p>`;

  const xStep = cw / (allDates.length - 1);
  const lines = top5.map((lang) => {
    const series = seriesMap[lang];
    const safe = sanitizeColor(colorMap[lang]) || `hsl(${[...lang].reduce((a, c) => a + c.charCodeAt(0), 0) % 360}, 55%, 55%)`;
    const pts = series.map((v, i) => `${(pad.left + i * xStep).toFixed(1)},${(pad.top + ch - (v / maxCount) * ch).toFixed(1)}`).join(" ");
    return `<polyline points="${pts}" fill="none" stroke="${escapeHtml(safe)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="0.85"/>`;
  }).join("");

  const yTicks = [0, Math.round(maxCount / 2), maxCount];
  const yLabels = yTicks.map((v) => `<text x="${pad.left - 4}" y="${(pad.top + ch - (v / maxCount) * ch + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--text-muted)">${v}</text>`).join("");

  const xLabelCount = Math.min(6, allDates.length);
  const xLabelStep = Math.floor((allDates.length - 1) / (xLabelCount - 1));
  const xLabels = Array.from({ length: xLabelCount }, (_, i) => {
    const idx = Math.min(i * xLabelStep, allDates.length - 1);
    const d = allDates[idx];
    const short = d.slice(5);
    return `<text x="${(pad.left + idx * xStep).toFixed(1)}" y="${h - 4}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${short}</text>`;
  }).join("");

  const legend = top5.map((lang) => {
    const safe = sanitizeColor(colorMap[lang]) || `hsl(${[...lang].reduce((a, c) => a + c.charCodeAt(0), 0) % 360}, 55%, 55%)`;
    return `<span class="mini-bar-label"><span class="lang-dot" style="background:${escapeHtml(safe)}"></span>${escapeHtml(lang)}</span>`;
  }).join("  ");

  return `<div class="lang-trend-chart"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="max-width:100%;height:auto">${yLabels}${xLabels}${lines}</svg><div class="lang-trend-legend">${legend}</div></div>`;
}

function renderLanguageChart(langTrends, colorMap) {
  if (!langTrends?.trends)
    return `<p class="text-muted">No data</p>`;

  const langTotals = {};
  for (const [lang, entries] of Object.entries(langTrends.trends)) {
    langTotals[lang] = entries.reduce((sum, e) => sum + e.count, 0);
  }

  const sorted = Object.entries(langTotals).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 12);
  const otherCount = sorted.slice(12).reduce((s, [, c]) => s + c, 0);
  if (otherCount > 0) top.push(["Other", otherCount]);

  const total = top.reduce((s, [, c]) => s + c, 0) || 1;
  const r = 80, cx = 100, cy = 100, strokeWidth = 28;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const segments = top.map(([lang, count]) => {
    const pct = count / total;
    const dashLen = pct * circumference;
    const color = lang === "Other" ? "oklch(0.55 0.01 25)" : langColor(lang, colorMap);
    const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${escapeHtml(color)}" stroke-width="${strokeWidth}" stroke-dasharray="${dashLen} ${circumference - dashLen}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
    offset += dashLen;
    return seg;
  });

  const svg = `<svg class="donut-svg" viewBox="0 0 200 200" width="200" height="200">${segments.join("")}<text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="var(--text)" font-size="18" font-weight="700">${sorted.length}</text><text x="${cx}" y="${cy + 12}" text-anchor="middle" fill="var(--text-muted)" font-size="11">languages</text></svg>`;

  const legend = top.map(([lang, count]) => {
    const pct = ((count / total) * 100).toFixed(1);
    const color = lang === "Other" ? "oklch(0.55 0.01 25)" : langColor(lang, colorMap);
    const spark = renderLangSparkline(langTrends.trends[lang] || [], color);
    return `<div class="donut-legend-row"><span class="lang-dot" style="background:${escapeHtml(color)}"></span><span class="donut-legend-name">${escapeHtml(lang)}</span>${spark}<span class="text-xs text-muted">${pct}%</span><span class="donut-legend-count">${count}</span></div>`;
  }).join("");

  const maxCount = top[0]?.[1] || 1;
  const bars = top.map(([lang, count]) => {
    const pct = ((count / maxCount) * 100).toFixed(1);
    const color = lang === "Other" ? "oklch(0.55 0.01 25)" : langColor(lang, colorMap);
    return `<div class="lang-bar-row">
      <span class="lang-bar-label">${escapeHtml(lang)}</span>
      <div class="lang-bar-track"><div class="lang-bar-fill" style="width:${pct}%;background:${escapeHtml(color)}"></div></div>
      <span class="lang-bar-count">${count}</span>
    </div>`;
  }).join("");

  return `<div class="donut-layout"><div>${svg}</div><div class="donut-legend">${legend}</div></div>
    <div class="lang-bar-chart">${bars}</div>`;
}

// --- ROUTER ---

async function renderRepoDetail(params) {
  const app = document.getElementById("app");
  const name = params.get("name");
  if (!name) { app.innerHTML = `<div class="empty-state"><h3>No repo specified</h3></div>`; return; }

  app.innerHTML = `<div class="loading"><div class="spinner"></div> Loading history for ${escapeHtml(name)}...</div>`;

  const data = await fetchJSON(`${API}/repo?name=${encodeURIComponent(name)}`);
  const repo = data?.repo;

  const dates = appState.index?.availableDates || [];

  app.innerHTML = `
    <a href="#/" class="repo-detail-back">&larr; Back to trending</a>
    <div class="repo-detail-header">
      <div class="repo-detail-title">
        <h2><a href="https://github.com/${escapeHtml(name)}" target="_blank" rel="noopener">${escapeHtml(name)}</a></h2>
        <button class="bookmark-btn" data-repo="${escapeHtml(name)}">${isBookmarked(name) ? "★ Unwatch" : "☆ Watch"}</button>
      </div>
      ${repo ? `
        <p class="repo-detail-desc">${escapeHtml(repo.description || "")}</p>
        <div class="repo-meta">
          ${repo.language ? `<span>${(() => { const live = currentRepos.find((r) => r.name === name); const sc = live ? sanitizeColor(live.languageColor) : null; return sc ? `<span class="lang-dot" style="background:${sc}"></span> ` : ""; })()}${escapeHtml(repo.language)}</span>` : ""}
          <span>Trended <strong>${repo.count}</strong> day${repo.count !== 1 ? "s" : ""}</span>
          <span>First seen: ${repo.firstSeen}</span>
          <span>Last seen: ${repo.lastSeen}</span>
          ${repo.firstStars != null && repo.latestStars != null && repo.latestStars !== repo.firstStars ? `<span class="star-growth ${repo.latestStars > repo.firstStars ? "up" : "down"}">&#9733; ${formatNum(repo.firstStars)} &rarr; ${formatNum(repo.latestStars)} (${repo.latestStars > repo.firstStars ? "+" : ""}${formatNum(repo.latestStars - repo.firstStars)})</span>` : ""}
        </div>
        ${(() => {
          const live = currentRepos.find((r) => r.name === name);
          const contributors = live?.builtBy || [];
          if (!contributors.length) return "";
          return `<div class="repo-detail-contributors"><h3>Contributors</h3><div class="contributor-links">${contributors.map((u) => `<a href="https://github.com/${escapeHtml(u.username)}" target="_blank" rel="noopener" title="${escapeHtml(u.username)}"><img data-src="${escapeHtml(u.avatar)}${u.avatar.includes("?") ? "&" : "?"}s=40" alt="${escapeHtml(u.username)}" class="lazy-img"> ${escapeHtml(u.username)}</a>`).join("")}</div></div>`;
        })()}
        ${repo.dates?.length ? `
          <div class="repo-detail-section">
            <h3>Trending Activity</h3>
            ${renderSparkline(repo.dates, dates.length ? [...dates].sort() : repo.dates, { width: 600, height: 40, strokeWidth: 2, style: "max-width:100%;height:auto;" })}
          </div>
          <div class="repo-detail-section">
            <h3>Dates Trending (${repo.dates.length})</h3>
            <div class="date-chips">
              ${[...repo.dates].sort().reverse().map((d) => `<a href="#/archive?date=${d}" class="date-chip">${d}</a>`).join("")}
            </div>
          </div>
        ` : ""}
      ` : `<p class="text-muted">No trending history found for this repo.</p>`}
    </div>
  `;
}

async function renderBookmarks() {
  const app = document.getElementById("app");
  const bookmarks = getBookmarks();

  if (!bookmarks.length) {
    app.innerHTML = `
      <div class="empty-state">
        <h3>No bookmarks yet</h3>
        <p>Watch repos by expanding a card and clicking the Watch button, or press <kbd>b</kbd> on a focused card.</p>
        <a href="#/" class="toggle-btn active cta-link">Browse Trending</a>
      </div>
    `;
    return;
  }

  app.innerHTML = `<div class="loading"><div class="spinner"></div> Loading bookmarks...</div>`;

  const [freqData, todayData] = await Promise.all([
    fetchJSON(`${API}/analytics?type=frequency`),
    fetchJSON(`${API}/trending?period=daily&lang=all`),
  ]);

  const freqMap = new Map((freqData?.repos || []).map((r) => [r.name, r]));
  const trendingSet = new Set((todayData?.repos || []).map((r) => r.name));

  const rows = bookmarks.map((name) => {
    const freq = freqMap.get(name);
    return {
      name,
      language: freq?.language || "",
      count: freq?.count || 0,
      lastSeen: freq?.lastSeen || "—",
      firstSeen: freq?.firstSeen || "—",
      isTrending: trendingSet.has(name),
    };
  });

  const trendingCount = rows.filter((r) => r.isTrending).length;
  const savedSort = localStorage.getItem("bookmark-sort") || "trending";
  const sortFns = {
    trending: (a, b) => b.isTrending - a.isTrending || b.count - a.count,
    name: (a, b) => a.name.localeCompare(b.name),
    frequency: (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    lastseen: (a, b) => (b.lastSeen === "—" ? "" : b.lastSeen).localeCompare(a.lastSeen === "—" ? "" : a.lastSeen),
  };
  rows.sort(sortFns[savedSort] || sortFns.trending);

  app.innerHTML = `
    <h2 class="page-title">Bookmarks ${appState.user ? '<span id="sync-indicator" class="sync-indicator"></span>' : ''}</h2>
    <div class="controls">
      <span class="text-sm text-muted">
        ${bookmarks.length} watched repo${bookmarks.length !== 1 ? "s" : ""}${trendingCount > 0 ? ` &middot; <span class="diff-added">${trendingCount} trending now</span>` : ""}
      </span>
      <span class="controls-spacer"></span>
      <div class="search-box"><input type="text" id="bookmark-filter" placeholder="Filter bookmarks…" style="width:160px"></div>
      <select id="bookmark-sort">
        <option value="trending"${savedSort === "trending" ? " selected" : ""}>Trending first</option>
        <option value="name"${savedSort === "name" ? " selected" : ""}>Name</option>
        <option value="frequency"${savedSort === "frequency" ? " selected" : ""}>Most frequent</option>
        <option value="lastseen"${savedSort === "lastseen" ? " selected" : ""}>Last seen</option>
      </select>
      <button class="btn-small btn-muted" id="export-bookmarks">Export</button>
      <label class="btn-small btn-muted import-label">Import <input type="file" id="import-bookmarks" accept=".json" hidden></label>
    </div>
    <div class="bookmarks-list">
      ${rows.map((r) => `
        <div class="bookmark-row">
          <div class="bookmark-info">
            <div>
              <a href="#/repo?name=${encodeURIComponent(r.name)}">${escapeHtml(r.name)}</a>
              ${r.isTrending ? '<span class="new-badge">TRENDING</span>' : ""}
              ${r.language ? `<span class="freq-lang">${escapeHtml(r.language)}</span>` : ""}
            </div>
            <div class="text-xs text-muted">
              ${r.count > 0 ? `Trended ${r.count} day${r.count !== 1 ? "s" : ""} &middot; ` : ""}Last seen ${r.lastSeen}${r.firstSeen !== "—" && r.firstSeen !== r.lastSeen ? ` &middot; First seen ${r.firstSeen}` : ""}
            </div>
          </div>
          <button class="bookmark-btn" data-repo="${escapeHtml(r.name)}">★ Unwatch</button>
        </div>
      `).join("")}
    </div>
    ${!appState.user && bookmarks.length >= 3 && !localStorage.getItem("sync-hint-dismissed") ? `
      <div class="sync-hint" id="sync-hint">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path></svg>
        <a href="/api/auth/login">Sign in with GitHub</a> to sync bookmarks across devices
        <button class="sync-hint-close" id="sync-hint-close" aria-label="Dismiss">&times;</button>
      </div>
    ` : ""}
  `;

  document.getElementById("export-bookmarks")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(getBookmarks(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "snacklist-bookmarks.json";
    a.click();
    URL.revokeObjectURL(url);
    localStorage.setItem("bookmarks-exported", "1");
    document.getElementById("bookmark-backup-hint")?.remove();
  });

  if (bookmarks.length >= 10 && !localStorage.getItem("bookmarks-exported")) {
    const hint = document.createElement("div");
    hint.id = "bookmark-backup-hint";
    hint.className = "first-visit-hint";
    hint.innerHTML = `You have ${bookmarks.length} bookmarks — consider <strong>exporting a backup</strong>`;
    hint.addEventListener("click", () => { hint.remove(); localStorage.setItem("bookmarks-exported", "1"); });
    document.body.appendChild(hint);
    setTimeout(() => { if (hint.parentNode) { hint.classList.add("fade-out"); setTimeout(() => hint.remove(), 300); } }, 8000);
  }

  document.getElementById("import-bookmarks")?.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!Array.isArray(imported) || !imported.every((n) => typeof n === "string")) throw new Error();
        const current = getBookmarks();
        const merged = [...new Set([...current, ...imported])];
        localStorage.setItem("bookmarks", JSON.stringify(merged));
        updateBookmarkBadge();
        renderBookmarks();
      } catch {
        alert("Invalid bookmarks file. Expected a JSON array of repo names.");
      }
    };
    reader.readAsText(file);
  });

  document.getElementById("sync-hint-close")?.addEventListener("click", () => {
    localStorage.setItem("sync-hint-dismissed", "1");
    document.getElementById("sync-hint")?.remove();
  });

  if (appState.user) updateSyncIndicator();

  function applyBookmarkFilter() {
    const q = (document.getElementById("bookmark-filter")?.value || "").toLowerCase().trim();
    const list = app.querySelector(".bookmarks-list");
    if (!list) return;
    list.querySelectorAll(".bookmark-row").forEach((row, i) => {
      const r = rows[i];
      if (!r) return;
      row.style.display = !q || r.name.toLowerCase().includes(q) || r.language.toLowerCase().includes(q) ? "" : "none";
    });
  }

  document.getElementById("bookmark-sort")?.addEventListener("change", (e) => {
    localStorage.setItem("bookmark-sort", e.target.value);
    const list = app.querySelector(".bookmarks-list");
    if (!list) return;
    const sortFn = sortFns[e.target.value] || sortFns.trending;
    rows.sort(sortFn);
    list.innerHTML = rows.map((r) => `
      <div class="bookmark-row">
        <div class="bookmark-info">
          <div>
            <a href="#/repo?name=${encodeURIComponent(r.name)}">${escapeHtml(r.name)}</a>
            ${r.isTrending ? '<span class="new-badge">TRENDING</span>' : ""}
            ${r.language ? `<span class="freq-lang">${escapeHtml(r.language)}</span>` : ""}
          </div>
          <div class="text-xs text-muted">
            ${r.count > 0 ? `Trended ${r.count} day${r.count !== 1 ? "s" : ""} &middot; ` : ""}Last seen ${r.lastSeen}${r.firstSeen !== "—" && r.firstSeen !== r.lastSeen ? ` &middot; First seen ${r.firstSeen}` : ""}
          </div>
        </div>
        <button class="bookmark-btn" data-repo="${escapeHtml(r.name)}">★ Unwatch</button>
      </div>
    `).join("");
    applyBookmarkFilter();
  });

  document.getElementById("bookmark-filter")?.addEventListener("input", applyBookmarkFilter);
}

async function renderNotFound() {
  const app = document.getElementById("app");
  const { page } = parseHash();
  app.innerHTML = `
    <div class="not-found">
      <h2>404</h2>
      <p>Page <code>${escapeHtml(page)}</code> doesn't exist.</p>
      <a href="#/" class="toggle-btn active cta-link">Go to Trending</a>
    </div>
  `;
}

function parseHash() {
  const hash = (location.hash || "#/").slice(1);
  const [path, qs] = hash.split("?");
  const params = new URLSearchParams(qs || "");
  return { page: path.replace("/", "") || "trending", params };
}

let suppressHashChange = false;
const scrollPositions = new Map();
function syncHash(extraParams) {
  const { page } = parseHash();
  const params = new URLSearchParams();
  if (appState.period !== "daily") params.set("period", appState.period);
  if (appState.language !== "all") params.set("lang", appState.language);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (v != null) params.set(k, v);
    }
  }
  const qs = params.toString();
  const newHash = `#/${page}${qs ? "?" + qs : ""}`;
  if (location.hash !== newHash) {
    suppressHashChange = true;
    location.hash = newHash;
  }
}

function showError(container, message) {
  const target = typeof container === "string" ? document.getElementById(container) : container;
  if (!target) return;
  target.innerHTML = `
    <div class="error-boundary">
      <h3 class="error-title">Something went wrong</h3>
      <p>${escapeHtml(message)}</p>
      <button id="error-retry" class="error-retry-btn">Try again</button>
    </div>
  `;
  target.querySelector("#error-retry")?.addEventListener("click", () => route());
}

function route() {
  const prevHash = scrollPositions._currentHash;
  if (prevHash) scrollPositions.set(prevHash, window.scrollY);

  const { page, params } = parseHash();
  const currentHash = location.hash || "#/";
  scrollPositions._currentHash = currentHash;

  if (params.has("period")) appState.period = params.get("period");
  if (params.has("lang")) appState.language = params.get("lang");

  document.querySelectorAll(".nav-link, .bottom-nav-item").forEach((link) => {
    const isActive = link.dataset.page === page;
    link.classList.toggle("active", isActive);
    if (isActive) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  const app = document.getElementById("app");
  const knownPages = { "": true, trending: true, archive: true, analytics: true, repo: true, bookmarks: true };
  const renderMap = { archive: renderArchive, analytics: renderAnalytics, repo: () => renderRepoDetail(params), bookmarks: renderBookmarks };
  const render = knownPages[page] ? (renderMap[page] || renderTrending) : renderNotFound;

  app.classList.add("page-transition");
  app.classList.add("page-fade-out");

  const proceed = () => {
    render()
      .then(() => {
        app.classList.remove("page-fade-out");
        app.classList.add("page-enter");
        setTimeout(() => app.classList.remove("page-enter"), 400);
        const saved = scrollPositions.get(currentHash);
        if (saved != null) requestAnimationFrame(() => window.scrollTo(0, saved));
        else window.scrollTo(0, 0);
      })
      .catch((err) => {
        showError("app", err.message || "Failed to load page. Please try again.");
        app.classList.remove("page-fade-out");
      });
  };

  if (getComputedStyle(app).transitionDuration === "0s") {
    proceed();
  } else {
    setTimeout(proceed, 150);
  }
}

const lazyObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      const img = entry.target;
      img.src = img.dataset.src;
      img.removeAttribute("data-src");
      img.classList.remove("lazy-img");
      lazyObserver.unobserve(img);
    }
  }
}, { rootMargin: "200px" });

const lazyMutationObserver = new MutationObserver((mutations) => {
  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType !== 1) continue;
      const imgs = node.matches?.(".lazy-img") ? [node] : node.querySelectorAll?.(".lazy-img") || [];
      for (const img of imgs) lazyObserver.observe(img);
    }
  }
});

function initBackToTop() {
  const btn = document.getElementById("back-to-top");
  if (!btn) return;
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        btn.classList.toggle("visible", window.scrollY > 400);
        ticking = false;
      });
      ticking = true;
    }
  });
  btn.addEventListener("click", () => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    window.scrollTo({ top: 0, behavior: motion });
  });
}

function initCardExpand() {
  document.getElementById("app").addEventListener("click", (e) => {
    const langChip = e.target.closest(".lang-chip[data-lang]");
    if (langChip) {
      const lang = langChip.dataset.lang;
      const { page } = parseHash();
      if (page === "" || page === "trending") {
        const slug = langToSlug(lang);
        appState.language = slug;
        const select = document.getElementById("lang-select");
        if (select) select.value = slug;
        syncHash();
        loadTrendingData();
      }
      return;
    }
    const bmBtn = e.target.closest(".bookmark-btn");
    if (bmBtn) {
      const name = bmBtn.dataset.repo;
      const added = toggleBookmark(name);
      bmBtn.textContent = added ? "★ Unwatch" : "☆ Watch";
      const card = bmBtn.closest(".repo-card");
      if (card) {
        const nameEl = card.querySelector(".repo-name");
        const existing = nameEl?.querySelector(".bookmark-badge");
        if (added && !existing) {
          const badge = document.createElement("span");
          badge.className = "bookmark-badge";
          badge.textContent = "WATCHING";
          nameEl.querySelector("a")?.after(badge);
        } else if (!added && existing) {
          existing.remove();
        }
      }
      return;
    }
    const viewBtn = e.target.closest("[data-view]");
    if (viewBtn) {
      const mode = viewBtn.dataset.view;
      localStorage.setItem("view-mode", mode);
      route();
      return;
    }
    if (e.target.closest("a, button")) return;
    const card = e.target.closest(".repo-card");
    if (!card) return;
    const expand = card.querySelector(".repo-expand");
    if (!expand) return;
    const showing = !expand.hidden;
    expand.hidden = showing;
    card.classList.toggle("expanded", !showing);
  });
  document.getElementById("app").addEventListener("dblclick", (e) => {
    if (e.target.closest("a, button")) return;
    const card = e.target.closest(".repo-card");
    if (!card) return;
    const link = card.querySelector(".repo-name a[href]");
    if (link && link.href) window.open(link.href, "_blank", "noopener");
  });
}

async function init() {
  initThemeToggle();
  initCBToggle();
  initGlobalSearch();
  initCardExpand();
  updateBookmarkBadge();
  lazyMutationObserver.observe(document.getElementById("app"), { childList: true, subtree: true });
  try {
    await loadIndex();
  } catch {
    showError("app", "Could not connect to the API. Please refresh the page.");
    return;
  }
  const authed = await checkAuth();
  updateAuthUI();
  if (authed) await syncBookmarks();
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#auth-nav")) {
      const dd = document.getElementById("auth-dropdown");
      if (dd) dd.hidden = true;
    }
  });
  window.addEventListener("hashchange", () => {
    if (suppressHashChange) { suppressHashChange = false; return; }
    route();
  });
  document.addEventListener("keydown", handleKeyboard);
  initBackToTop();
  checkHealthAlert();
  initOfflineIndicator();
  route();
}

async function checkHealthAlert() {
  try {
    const health = await fetchJSON(`${API}/health`);
    if (!health?.lastScrape) return;
    const hoursAgo = (Date.now() - new Date(health.lastScrape).getTime()) / 3600000;
    if (hoursAgo < 24) return;
    const existing = document.getElementById("health-alert");
    if (existing) return;
    const severity = hoursAgo > 48 ? "error" : "warn";
    const banner = document.createElement("div");
    banner.id = "health-alert";
    banner.className = `health-alert health-alert-${severity}`;
    banner.innerHTML = `<span>Scraper hasn't run in ${Math.floor(hoursAgo)}h. Data may be stale.</span><button class="health-alert-close" aria-label="Dismiss">&times;</button>`;
    banner.querySelector("button").addEventListener("click", () => banner.remove());
    document.querySelector(".main")?.prepend(banner);
  } catch {}
}

function initOfflineIndicator() {
  function update() {
    let banner = document.getElementById("offline-banner");
    if (!navigator.onLine) {
      if (banner) return;
      banner = document.createElement("div");
      banner.id = "offline-banner";
      banner.className = "offline-banner";
      banner.textContent = "You’re offline — showing cached data";
      document.querySelector(".main")?.prepend(banner);
    } else if (banner) {
      banner.remove();
    }
  }
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  update();
}

function handleKeyboard(e) {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
  const { page } = parseHash();

  if (page === "archive") {
    if (e.key === "ArrowLeft") {
      document.getElementById("prev-day")?.click();
    } else if (e.key === "ArrowRight") {
      document.getElementById("next-day")?.click();
    }
  }

  if (e.key === "f" && page === "bookmarks") {
    e.preventDefault();
    document.getElementById("bookmark-filter")?.focus();
    return;
  }

  if (e.key === "/" && document.activeElement !== document.getElementById("global-search")) {
    e.preventDefault();
    document.getElementById("global-search")?.focus();
    return;
  }

  if (e.key === "d" || e.key === "w") {
    const period = e.key === "d" ? "daily" : "weekly";
    if (appState.period !== period) {
      appState.period = period;
      syncHash();
      route();
    }
  }

  if (e.key === "j" || e.key === "k") {
    const cards = document.querySelectorAll(".repo-card");
    if (cards.length === 0) return;
    const current = document.querySelector(".repo-card.kb-focus");
    let idx = current ? [...cards].indexOf(current) : -1;
    if (current) current.classList.remove("kb-focus");
    idx = e.key === "j" ? Math.min(idx + 1, cards.length - 1) : Math.max(idx - 1, 0);
    cards[idx].classList.add("kb-focus");
    cards[idx].scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    return;
  }

  if (e.key === "Enter") {
    const focused = document.querySelector(".repo-card.kb-focus");
    if (focused) {
      const link = focused.querySelector(".repo-name a");
      if (link) link.click();
    }
    return;
  }

  if (e.key === "b") {
    const focused = document.querySelector(".repo-card.kb-focus");
    if (focused) {
      const nameEl = focused.querySelector(".repo-name a");
      if (nameEl) {
        const repoName = decodeURIComponent(focused.querySelector(".repo-history-link")?.getAttribute("href")?.split("name=")[1] || "");
        if (repoName) {
          const added = toggleBookmark(repoName);
          const badge = focused.querySelector(".bookmark-badge");
          if (added && !badge) {
            const span = document.createElement("span");
            span.className = "bookmark-badge";
            span.textContent = "WATCHING";
            nameEl.after(span);
          } else if (!added && badge) {
            badge.remove();
          }
          const bmBtn = focused.querySelector(".bookmark-btn");
          if (bmBtn) bmBtn.textContent = added ? "★ Unwatch" : "☆ Watch";
        }
      }
    }
    return;
  }

  if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
    e.preventDefault();
    toggleShortcutModal();
  }

  if (e.key === "Escape") {
    const modal = document.getElementById("shortcut-modal");
    if (modal) modal.remove();
  }
}

function toggleShortcutModal() {
  const existing = document.getElementById("shortcut-modal");
  if (existing) { existing.remove(); return; }

  const overlay = document.createElement("div");
  overlay.id = "shortcut-modal";
  overlay.className = "modal-overlay";
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });

  overlay.innerHTML = `
    <div class="modal-content" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" tabindex="-1">
      <h3 class="modal-title">Keyboard Shortcuts</h3>
      <table class="shortcut-table">
        <tr><td><kbd>/</kbd></td><td>Focus search</td></tr>
        <tr><td><kbd>?</kbd></td><td>Toggle this help</td></tr>
        <tr><td><kbd>d</kbd></td><td>Switch to daily</td></tr>
        <tr><td><kbd>w</kbd></td><td>Switch to weekly</td></tr>
        <tr><td><kbd>&larr;</kbd></td><td>Previous day (archive)</td></tr>
        <tr><td><kbd>&rarr;</kbd></td><td>Next day (archive)</td></tr>
        <tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>Navigate repo cards</td></tr>
        <tr><td><kbd>Enter</kbd></td><td>Open focused repo</td></tr>
        <tr><td><kbd>b</kbd></td><td>Toggle bookmark on focused repo</td></tr>
        <tr><td><kbd>f</kbd></td><td>Filter bookmarks (bookmarks page)</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Close modal / blur search</td></tr>
      </table>
      <p class="modal-hint">Press <kbd>Esc</kbd> or click outside to close</p>
      <button class="btn-small btn-muted modal-close" id="modal-close-btn">Close</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const content = overlay.querySelector(".modal-content");
  content.focus();

  overlay.querySelector("#modal-close-btn").addEventListener("click", () => overlay.remove());

  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      const focusable = overlay.querySelectorAll('button, [tabindex="-1"]');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
}

function showFirstVisitHint() {
  if (localStorage.getItem("shortcut-hint-seen")) return;
  const hint = document.createElement("div");
  hint.className = "first-visit-hint";
  hint.innerHTML = `Tip: press <kbd>?</kbd> to see keyboard shortcuts`;
  hint.addEventListener("click", () => { hint.remove(); localStorage.setItem("shortcut-hint-seen", "1"); });
  document.body.appendChild(hint);
  setTimeout(() => { if (hint.parentNode) { hint.classList.add("fade-out"); setTimeout(() => { hint.remove(); localStorage.setItem("shortcut-hint-seen", "1"); }, 300); } }, 6000);
}

init().then(() => setTimeout(showFirstVisitHint, 1500));
