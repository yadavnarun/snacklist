// App-wide state: preferences, bookmarks and the signed-in user.
//
// Bookmark model:
//  - Signed out: bookmarks live in localStorage only.
//  - Signed in:  the server (D1 + the user's GitHub "snacklist" list) is the source of truth.
//                On first sign-in on a device, local-only bookmarks are uploaded once, then local
//                storage mirrors the server. Each toggle is a single add/remove call, so deletions
//                made on one device don't get resurrected by another.

const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = (what) => listeners.forEach((fn) => fn(what));

const ls = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

// ---- preferences -----------------------------------------------------------

export const prefs = {
  get: (k, fallback) => ls.get(`pref:${k}`, fallback),
  set: (k, v) => ls.set(`pref:${k}`, v),
};

export function currentTheme() {
  return document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("theme", theme);
  } catch {}
  emit("theme");
}

// ---- auth ------------------------------------------------------------------

export const state = { user: null, sync: "idle" };

export async function loadUser() {
  try {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    state.user = res.ok ? await res.json() : null;
  } catch {
    state.user = null;
  }
  emit("user");
  if (state.user) await syncFromServer();
  return state.user;
}

export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
  state.user = null;
  state.sync = "idle";
  emit("user");
}

// ---- bookmarks -------------------------------------------------------------

// Legacy key "bookmarks" (array of names) is kept so existing users keep their saves.
let saved = new Set(ls.get("bookmarks", []));
const persist = () => ls.set("bookmarks", [...saved]);

export const bookmarks = {
  has: (name) => saved.has(name),
  list: () => [...saved],
  get size() {
    return saved.size;
  },
};

function setSync(s) {
  state.sync = s;
  emit("sync");
}

async function serverCall(method, path, body) {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

async function syncFromServer() {
  setSync("syncing");
  try {
    const { bookmarks: rows } = await serverCall("GET", "/api/bookmarks");
    const remote = new Set(rows.map((r) => r.repo_name));
    const mergedKey = `bookmarks-merged:${state.user.github_id}`;
    if (!ls.get(mergedKey, false)) {
      const localOnly = [...saved].filter((n) => !remote.has(n));
      if (localOnly.length) {
        await serverCall("PUT", "/api/bookmarks", { bookmarks: [...remote, ...localOnly] });
        localOnly.forEach((n) => remote.add(n));
        // Best effort: mirror uploaded bookmarks into the GitHub list.
        for (const repo of localOnly) {
          serverCall("POST", "/api/github-star", { repo, action: "star" }).catch(() => {});
        }
      }
      ls.set(mergedKey, true);
    }
    saved = remote;
    persist();
    emit("bookmarks");
    setSync("synced");
  } catch {
    setSync("error");
  }
}

export async function toggleBookmark(name) {
  const adding = !saved.has(name);
  if (adding) saved.add(name);
  else saved.delete(name);
  persist();
  emit("bookmarks");

  if (!state.user) return adding;
  setSync("syncing");
  try {
    if (adding) await serverCall("PUT", `/api/bookmarks/${name}`);
    else await serverCall("DELETE", `/api/bookmarks/${name}`);
    await serverCall("POST", "/api/github-star", { repo: name, action: adding ? "star" : "unstar" });
    setSync("synced");
  } catch {
    setSync("error");
  }
  return adding;
}

export function importBookmarks(names) {
  let added = 0;
  for (const n of names) {
    if (typeof n === "string" && /^[\w.-]+\/[\w.-]+$/.test(n) && !saved.has(n)) {
      saved.add(n);
      added++;
    }
  }
  persist();
  emit("bookmarks");
  if (state.user && added) serverCall("PUT", "/api/bookmarks", { bookmarks: [...saved] }).catch(() => setSync("error"));
  return added;
}
