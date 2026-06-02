# GitHub OAuth + D1 Bookmark Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add GitHub OAuth login so authenticated users can sync bookmarks to Cloudflare D1, while preserving the existing anonymous localStorage-only experience.

**Architecture:** GitHub OAuth flow handled entirely by CF Pages Functions. JWT stored in httpOnly cookie. Bookmarks persisted in D1 (SQLite). Frontend merges local + remote bookmarks on first login, then keeps both in sync on every toggle.

**Tech Stack:** Cloudflare Pages Functions, D1 (SQLite), GitHub OAuth, JWT (HS256, manual HMAC via Web Crypto API), vanilla JS frontend.

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `functions/lib/auth.js` | JWT sign/verify/parse using Web Crypto HMAC-SHA256. Cookie helpers. |
| `functions/api/auth/login.js` | Generate OAuth state, redirect to GitHub authorize URL |
| `functions/api/auth/callback.js` | Exchange code for token, fetch profile, upsert user, set JWT cookie |
| `functions/api/auth/me.js` | Validate JWT, return user profile |
| `functions/api/auth/logout.js` | Clear session cookie |
| `functions/api/bookmarks.js` | GET (list) and PUT (bulk sync) bookmarks for authenticated user |
| `functions/api/bookmarks/[[repo]].js` | DELETE a single bookmark (catch-all for `owner/repo` path) |
| `migrations/0001_init.sql` | D1 schema (users + bookmarks tables) |
| `tests/auth.test.js` | Unit tests for JWT helpers and bookmark merge logic |
| `tests/bookmarks-api.test.js` | Integration tests for bookmark CRUD endpoints |

### Modified Files
| File | What Changes |
|------|-------------|
| `wrangler.toml` | Add D1 binding |
| `functions/api/_middleware.js` | Allow POST/PUT/DELETE on auth + bookmark routes |
| `public/sw.js` | Network-only cache for `/api/auth/*` and `/api/bookmarks/*` |
| `public/js/app.js` | Auth state, sync logic, login/logout UI, sync indicator, login prompt |
| `public/css/style.css` | Auth button, avatar, dropdown, sync indicator, login prompt banner styles |
| `public/index.html` | (No changes — all UI is rendered by app.js into `#app` and nav) |
| `docs/USER-ACTION-ITEMS.md` | Add GitHub OAuth App + D1 setup steps |

---

### Task 1: D1 Schema Migration

**Files:**
- Create: `migrations/0001_init.sql`

- [ ] **Step 1: Create the migration file**

```sql
-- migrations/0001_init.sql
CREATE TABLE IF NOT EXISTS users (
    github_id INTEGER PRIMARY KEY,
    username TEXT NOT NULL,
    avatar_url TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    last_login TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    github_id INTEGER NOT NULL REFERENCES users(github_id) ON DELETE CASCADE,
    repo_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(github_id, repo_name)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(github_id);
```

- [ ] **Step 2: Update wrangler.toml with D1 binding**

Add after the existing `[[r2_buckets]]` block in `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "snacklist-db"
database_id = "local"
```

Note: `database_id = "local"` is a placeholder for local dev. The real ID will be set after the user runs `wrangler d1 create snacklist-db`.

- [ ] **Step 3: Commit**

```bash
git add migrations/0001_init.sql wrangler.toml
git commit -m "feat: add D1 schema migration and binding for bookmark sync"
```

---

### Task 2: JWT Auth Library

**Files:**
- Create: `functions/lib/auth.js`
- Create: `tests/auth.test.js`

- [ ] **Step 1: Write failing tests for JWT sign/verify**

```javascript
// tests/auth.test.js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signJWT, verifyJWT, parseCookie } from "../functions/lib/auth.js";

const TEST_SECRET = "test-secret-key-minimum-32-chars!!";

describe("JWT sign and verify", () => {
  it("signs and verifies a valid token", async () => {
    const payload = { sub: 12345, username: "octocat", avatar: "https://example.com/avatar.png" };
    const token = await signJWT(payload, TEST_SECRET);
    assert.equal(typeof token, "string");
    assert.equal(token.split(".").length, 3);

    const decoded = await verifyJWT(token, TEST_SECRET);
    assert.equal(decoded.sub, 12345);
    assert.equal(decoded.username, "octocat");
    assert.ok(decoded.iat);
    assert.ok(decoded.exp);
    assert.ok(decoded.exp > decoded.iat);
  });

  it("rejects a tampered token", async () => {
    const token = await signJWT({ sub: 1 }, TEST_SECRET);
    const parts = token.split(".");
    parts[1] = parts[1].slice(0, -2) + "XX";
    const tampered = parts.join(".");
    const result = await verifyJWT(tampered, TEST_SECRET);
    assert.equal(result, null);
  });

  it("rejects an expired token", async () => {
    const payload = { sub: 1, username: "test", avatar: "" };
    const token = await signJWT(payload, TEST_SECRET, -1);
    const result = await verifyJWT(token, TEST_SECRET);
    assert.equal(result, null);
  });

  it("rejects a token signed with wrong secret", async () => {
    const token = await signJWT({ sub: 1 }, TEST_SECRET);
    const result = await verifyJWT(token, "wrong-secret-that-is-long-enough!!");
    assert.equal(result, null);
  });
});

describe("parseCookie", () => {
  it("parses a cookie string", () => {
    const val = parseCookie("foo=bar; snacklist_session=abc123; baz=qux", "snacklist_session");
    assert.equal(val, "abc123");
  });

  it("returns null for missing cookie", () => {
    const val = parseCookie("foo=bar", "snacklist_session");
    assert.equal(val, null);
  });

  it("returns null for empty string", () => {
    assert.equal(parseCookie("", "snacklist_session"), null);
    assert.equal(parseCookie(null, "snacklist_session"), null);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/auth.test.js`
Expected: FAIL — `functions/lib/auth.js` doesn't exist yet

- [ ] **Step 3: Implement JWT helpers**

```javascript
// functions/lib/auth.js

const SEVEN_DAYS = 7 * 24 * 60 * 60;
const COOKIE_NAME = "snacklist_session";

function base64urlEncode(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function getKey(secret) {
  const enc = new TextEncoder().encode(secret);
  return crypto.subtle.importKey("raw", enc, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signJWT(payload, secret, ttl = SEVEN_DAYS) {
  const header = base64urlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const claims = { ...payload, iat: now, exp: now + ttl };
  const body = base64urlEncode(JSON.stringify(claims));
  const signingInput = `${header}.${body}`;
  const key = await getKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64urlEncode(new Uint8Array(sig))}`;
}

export async function verifyJWT(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const key = await getKey(secret);
    const valid = await crypto.subtle.verify(
      "HMAC", key,
      base64urlDecode(sig),
      new TextEncoder().encode(`${header}.${body}`)
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64urlDecode(body)));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookie(cookieStr, name) {
  if (!cookieStr) return null;
  const match = cookieStr.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : null;
}

export async function getAuthUser(request, secret) {
  const cookieStr = request.headers.get("Cookie");
  const token = parseCookie(cookieStr, COOKIE_NAME);
  if (!token) return null;
  return verifyJWT(token, secret);
}

export function setSessionCookie(token) {
  return `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SEVEN_DAYS}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export { COOKIE_NAME };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/auth.test.js`
Expected: All 7 tests PASS

Note: These tests use Node.js built-in `crypto.subtle` (available in Node 19+). If running on older Node, the tests may need `--experimental-global-webcrypto` flag.

- [ ] **Step 5: Commit**

```bash
git add functions/lib/auth.js tests/auth.test.js
git commit -m "feat: add JWT sign/verify/cookie helpers with tests"
```

---

### Task 3: Auth Endpoints (login, callback, me, logout)

**Files:**
- Create: `functions/api/auth/login.js`
- Create: `functions/api/auth/callback.js`
- Create: `functions/api/auth/me.js`
- Create: `functions/api/auth/logout.js`

- [ ] **Step 1: Create login endpoint**

```javascript
// functions/api/auth/login.js

export async function onRequestGet({ env }) {
  const clientId = env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return new Response(JSON.stringify({ error: "OAuth not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const state = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${env.SITE_URL || "https://snacklist.narun.in"}/api/auth/callback`,
    scope: "read:user",
    state,
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://github.com/login/oauth/authorize?${params}`,
      "Set-Cookie": `snacklist_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/callback; Max-Age=600`,
    },
  });
}
```

- [ ] **Step 2: Create callback endpoint**

```javascript
// functions/api/auth/callback.js
import { signJWT, parseCookie, setSessionCookie } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (!code || !state) {
    return new Response("Missing code or state", { status: 400 });
  }

  const savedState = parseCookie(request.headers.get("Cookie"), "snacklist_oauth_state");
  if (!savedState || savedState !== state) {
    return new Response("Invalid state parameter", { status: 403 });
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  const tokenData = await tokenRes.json();
  if (tokenData.error || !tokenData.access_token) {
    return new Response(`OAuth error: ${tokenData.error_description || tokenData.error}`, { status: 400 });
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
    },
  });

  if (!userRes.ok) {
    return new Response("Failed to fetch GitHub profile", { status: 502 });
  }

  const ghUser = await userRes.json();
  const { id: github_id, login: username, avatar_url } = ghUser;

  await env.DB.prepare(
    `INSERT INTO users (github_id, username, avatar_url, last_login)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(github_id) DO UPDATE SET
       username = excluded.username,
       avatar_url = excluded.avatar_url,
       last_login = datetime('now')`
  ).bind(github_id, username, avatar_url).run();

  const jwt = await signJWT(
    { sub: github_id, username, avatar: avatar_url },
    env.JWT_SECRET
  );

  const siteUrl = env.SITE_URL || "https://snacklist.narun.in";

  return new Response(null, {
    status: 302,
    headers: {
      Location: `${siteUrl}/#/bookmarks`,
      "Set-Cookie": setSessionCookie(jwt),
    },
  });
}
```

- [ ] **Step 3: Create me endpoint**

```javascript
// functions/api/auth/me.js
import { getAuthUser } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({
    github_id: user.sub,
    username: user.username,
    avatar_url: user.avatar,
  }), {
    headers: { "Content-Type": "application/json" },
  });
}
```

- [ ] **Step 4: Create logout endpoint**

```javascript
// functions/api/auth/logout.js
import { clearSessionCookie } from "../../lib/auth.js";

export async function onRequestPost() {
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": clearSessionCookie(),
    },
  });
}
```

- [ ] **Step 5: Commit**

```bash
git add functions/api/auth/login.js functions/api/auth/callback.js functions/api/auth/me.js functions/api/auth/logout.js
git commit -m "feat: add GitHub OAuth auth endpoints (login, callback, me, logout)"
```

---

### Task 4: Bookmark API Endpoints

**Files:**
- Create: `functions/api/bookmarks.js`
- Create: `functions/api/bookmarks/[[repo]].js`
- Create: `tests/bookmarks-api.test.js`

- [ ] **Step 1: Write failing tests for bookmark endpoints**

```javascript
// tests/bookmarks-api.test.js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signJWT } from "../functions/lib/auth.js";

const TEST_SECRET = "test-secret-key-minimum-32-chars!!";

function makeAuthHeaders(token) {
  return { Cookie: `snacklist_session=${token}` };
}

class MockD1 {
  constructor() {
    this.users = [];
    this.bookmarks = [];
  }

  prepare(sql) {
    const self = this;
    return {
      _sql: sql,
      _binds: [],
      bind(...args) {
        this._binds = args;
        return this;
      },
      async run() {
        if (this._sql.includes("INSERT INTO bookmarks")) {
          const [gid, repo] = this._binds;
          if (!self.bookmarks.find((b) => b.github_id === gid && b.repo_name === repo)) {
            self.bookmarks.push({ github_id: gid, repo_name: repo, created_at: new Date().toISOString() });
          }
          return { success: true };
        }
        if (this._sql.includes("DELETE FROM bookmarks WHERE github_id")) {
          const [gid] = this._binds;
          self.bookmarks = self.bookmarks.filter((b) => b.github_id !== gid);
          return { success: true };
        }
        return { success: true };
      },
      async all() {
        if (this._sql.includes("SELECT")) {
          const [gid] = this._binds;
          const results = self.bookmarks.filter((b) => b.github_id === gid);
          return { results };
        }
        return { results: [] };
      },
    };
  }

  batch(stmts) {
    return Promise.all(stmts.map((s) => s.run()));
  }
}

describe("bookmarks API", () => {
  it("returns 401 without auth", async () => {
    const { onRequestGet } = await import("../functions/api/bookmarks.js");
    const res = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", { headers: {} }),
      env: { JWT_SECRET: TEST_SECRET, DB: new MockD1() },
    });
    assert.equal(res.status, 401);
  });

  it("returns empty bookmarks for new user", async () => {
    const { onRequestGet } = await import("../functions/api/bookmarks.js");
    const token = await signJWT({ sub: 123, username: "test", avatar: "" }, TEST_SECRET);
    const res = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", { headers: makeAuthHeaders(token) }),
      env: { JWT_SECRET: TEST_SECRET, DB: new MockD1() },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.bookmarks, []);
  });

  it("PUT replaces bookmarks and GET returns them", async () => {
    const { onRequestGet, onRequestPut } = await import("../functions/api/bookmarks.js");
    const db = new MockD1();
    const token = await signJWT({ sub: 456, username: "test", avatar: "" }, TEST_SECRET);
    const env = { JWT_SECRET: TEST_SECRET, DB: db };

    const putRes = await onRequestPut({
      request: new Request("https://x.com/api/bookmarks", {
        method: "PUT",
        headers: { ...makeAuthHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: ["facebook/react", "nodejs/node"] }),
      }),
      env,
    });
    assert.equal(putRes.status, 200);

    const getRes = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", { headers: makeAuthHeaders(token) }),
      env,
    });
    const body = await getRes.json();
    assert.equal(body.bookmarks.length, 2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/bookmarks-api.test.js`
Expected: FAIL — modules don't exist yet

- [ ] **Step 3: Implement bookmarks.js (GET + PUT)**

```javascript
// functions/api/bookmarks.js
import { getAuthUser } from "../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT repo_name, created_at FROM bookmarks WHERE github_id = ? ORDER BY created_at DESC"
  ).bind(user.sub).all();

  return new Response(JSON.stringify({ bookmarks: results }), {
    headers: { "Content-Type": "application/json" },
  });
}

export async function onRequestPut({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await request.json();
  const repos = body.bookmarks;
  if (!Array.isArray(repos) || !repos.every((r) => typeof r === "string" && r.includes("/"))) {
    return new Response(JSON.stringify({ error: "Invalid bookmarks array" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const stmts = [
    env.DB.prepare("DELETE FROM bookmarks WHERE github_id = ?").bind(user.sub),
    ...repos.map((repo) =>
      env.DB.prepare(
        "INSERT INTO bookmarks (github_id, repo_name) VALUES (?, ?)"
      ).bind(user.sub, repo)
    ),
  ];
  await env.DB.batch(stmts);

  return new Response(JSON.stringify({ ok: true, count: repos.length }), {
    headers: { "Content-Type": "application/json" },
  });
}
```

- [ ] **Step 4: Implement single-bookmark DELETE**

```javascript
// functions/api/bookmarks/[[repo]].js
import { getAuthUser } from "../../lib/auth.js";

export async function onRequestDelete({ request, env, params }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const repoName = params.repo?.join("/");
  if (!repoName || !repoName.includes("/")) {
    return new Response(JSON.stringify({ error: "Invalid repo name" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  await env.DB.prepare(
    "DELETE FROM bookmarks WHERE github_id = ? AND repo_name = ?"
  ).bind(user.sub, repoName).run();

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" },
  });
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/bookmarks-api.test.js`
Expected: All 3 tests PASS

- [ ] **Step 6: Commit**

```bash
git add functions/api/bookmarks.js functions/api/bookmarks/\[\[repo\]\].js tests/bookmarks-api.test.js
git commit -m "feat: add bookmark CRUD API endpoints with tests"
```

---

### Task 5: Update Middleware

**Files:**
- Modify: `functions/api/_middleware.js`

- [ ] **Step 1: Update middleware to allow mutations on auth + bookmark routes**

Replace the entire content of `functions/api/_middleware.js`:

```javascript
// functions/api/_middleware.js

const MUTATION_ALLOWED = ["/api/auth/", "/api/bookmarks", "/api/_seed"];

export async function onRequest({ request, next }) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method !== "GET") {
    const allowed = MUTATION_ALLOWED.some((prefix) => path.startsWith(prefix));
    if (!allowed) {
      return new Response("Method Not Allowed", { status: 405 });
    }
    if (path.startsWith("/api/_seed") && url.hostname !== "localhost") {
      return new Response("Method Not Allowed", { status: 405 });
    }
  }

  const response = await next();
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}
```

- [ ] **Step 2: Run existing tests to verify nothing broke**

Run: `node --test tests/api.test.js`
Expected: All existing tests PASS

- [ ] **Step 3: Commit**

```bash
git add functions/api/_middleware.js
git commit -m "feat: update middleware to allow mutations on auth and bookmark routes"
```

---

### Task 6: Service Worker Updates

**Files:**
- Modify: `public/sw.js`

- [ ] **Step 1: Update service worker to skip caching auth and bookmark endpoints**

Replace the entire content of `public/sw.js`:

```javascript
const CACHE_NAME = "snacklist-v4";
const STATIC_ASSETS = ["/", "/css/style.css", "/js/app.js", "/manifest.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);

  if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/api/bookmarks")) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        return res;
      });
      return cached ? (fetchPromise.catch(() => {}), cached) : fetchPromise;
    })
  );
});
```

Key changes: bump to `v4`, network-passthrough (no `e.respondWith`) for `/api/auth/*` and `/api/bookmarks*`.

- [ ] **Step 2: Commit**

```bash
git add public/sw.js
git commit -m "feat: update service worker to bypass cache for auth and bookmark endpoints"
```

---

### Task 7: Frontend Auth State + Sync Logic

**Files:**
- Modify: `public/js/app.js`

This is the largest task. We add auth checking on page load, bookmark sync logic, and modify `toggleBookmark` to sync when authenticated.

- [ ] **Step 1: Add auth state to appState and auth helpers**

Insert after the `appState` declaration (after line 133 in `app.js`, after `summary: null,`):

```javascript
  user: null,
  syncStatus: "idle",
```

Then insert these new functions after the `updateBookmarkBadge` function (after line 423):

```javascript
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

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#auth-nav")) {
      const dd = document.getElementById("auth-dropdown");
      if (dd) dd.hidden = true;
    }
  }, { once: false });
}
```

- [ ] **Step 2: Modify `toggleBookmark` to trigger sync**

Replace the existing `toggleBookmark` function (lines 401-408):

```javascript
function toggleBookmark(name) {
  const bm = getBookmarks();
  const idx = bm.indexOf(name);
  if (idx >= 0) bm.splice(idx, 1); else bm.push(name);
  localStorage.setItem("bookmarks", JSON.stringify(bm));
  updateBookmarkBadge();
  if (appState.user) pushBookmarks();
  return idx < 0;
}
```

- [ ] **Step 3: Add auth check to init function**

Modify the `init` function. After the line `await loadIndex();` (after the try/catch block, around line 488), add:

```javascript
  const authed = await checkAuth();
  updateAuthUI();
  if (authed) await syncBookmarks();
```

- [ ] **Step 4: Add sync indicator and login prompt to renderBookmarks**

In `renderBookmarks`, after the line `<h2 class="page-title">Bookmarks</h2>` (around line 2161), add the sync indicator:

```javascript
    <h2 class="page-title">Bookmarks ${appState.user ? '<span id="sync-indicator" class="sync-indicator"></span>' : ''}</h2>
```

And after the closing `</div>` of the `.bookmarks-list` div (around line 2193), add the login prompt for unauthenticated users:

```javascript
    ${!appState.user && bookmarks.length >= 3 && !localStorage.getItem("sync-hint-dismissed") ? `
      <div class="sync-hint" id="sync-hint">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path></svg>
        <a href="/api/auth/login">Sign in with GitHub</a> to sync bookmarks across devices
        <button class="sync-hint-close" id="sync-hint-close" aria-label="Dismiss">&times;</button>
      </div>
    ` : ""}
```

Then add the event listener for dismiss. Inside `renderBookmarks`, after the `import-bookmarks` event listener block, add:

```javascript
  document.getElementById("sync-hint-close")?.addEventListener("click", () => {
    localStorage.setItem("sync-hint-dismissed", "1");
    document.getElementById("sync-hint")?.remove();
  });
```

Also after `renderBookmarks` renders, call `updateSyncIndicator()`:

At the end of `renderBookmarks`, just before the closing `}`, add:
```javascript
  if (appState.user) updateSyncIndicator();
```

- [ ] **Step 5: Commit**

```bash
git add public/js/app.js
git commit -m "feat: add frontend auth state, bookmark sync, and login/logout UI"
```

---

### Task 8: CSS Styles for Auth UI

**Files:**
- Modify: `public/css/style.css`

- [ ] **Step 1: Add auth styles at the end of style.css (before the @media print block)**

Insert before the `@media print {` rule (before line 1820):

```css
.auth-nav {
  position: relative;
  margin-left: 8px;
}
.auth-signin-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  background: var(--surface);
  text-decoration: none;
  transition: border-color 0.15s, background 0.15s;
  white-space: nowrap;
}
.auth-signin-btn:hover {
  border-color: var(--accent);
  background: var(--surface-hover);
  text-decoration: none;
}
.auth-user {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  transition: background 0.15s;
}
.auth-user:hover { background: var(--surface-hover); }
.auth-avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid var(--border);
}
.auth-username {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
}
.auth-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 8px 0;
  min-width: 180px;
  z-index: 200;
}
.auth-dropdown-info {
  padding: 8px 14px;
  font-size: 12px;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border);
}
.auth-dropdown-btn {
  display: block;
  width: 100%;
  padding: 8px 14px;
  font-size: 13px;
  text-align: left;
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
}
.auth-dropdown-btn:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.sync-indicator {
  font-size: 14px;
  margin-left: 8px;
  vertical-align: middle;
}
.sync-ok { color: var(--green); }
.sync-err {
  color: var(--orange);
  cursor: pointer;
}
.sync-spinning {
  display: inline-block;
  animation: spin 0.8s linear infinite;
  color: var(--text-muted);
}

.sync-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  margin-top: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 13px;
  color: var(--text-secondary);
}
.sync-hint svg { flex-shrink: 0; }
.sync-hint a { font-weight: 600; }
.sync-hint-close {
  margin-left: auto;
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  padding: 0 4px;
}
.sync-hint-close:hover { color: var(--text); }

@media (max-width: 768px) {
  .auth-username { display: none; }
  .auth-signin-btn span { display: none; }
}
```

- [ ] **Step 2: Add auth-related items to print hide list**

In the existing `@media print` block, add `.auth-nav` to the list of hidden elements:

```css
.header, .stats-bar, .bottom-nav, .back-to-top, .skip-link,
.search-box, #global-search, #search-results,
.refresh-btn, .export-group, .share-btn,
.compare-bar, #compare-toggle, .modal-overlay,
.load-more-btn, .heatmap, .auth-nav, .sync-hint { display: none !important; }
```

- [ ] **Step 3: Commit**

```bash
git add public/css/style.css
git commit -m "feat: add CSS styles for auth UI, sync indicator, and login prompt"
```

---

### Task 9: Update User Action Items

**Files:**
- Modify: `docs/USER-ACTION-ITEMS.md`

- [ ] **Step 1: Add OAuth setup instructions**

Append to the existing `docs/USER-ACTION-ITEMS.md`:

```markdown

## GitHub OAuth App Setup (for bookmark sync)

1. Go to https://github.com/settings/developers → "New OAuth App"
   - Application name: `Snacklist`
   - Homepage URL: `https://snacklist.narun.in`
   - Authorization callback URL: `https://snacklist.narun.in/api/auth/callback`
   - Click "Register application"
   - Copy the **Client ID** and generate a **Client Secret**

2. Create D1 database:
   ```bash
   wrangler d1 create snacklist-db
   ```
   Copy the `database_id` from the output and update `wrangler.toml`:
   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "snacklist-db"
   database_id = "<paste-id-here>"
   ```

3. Run the migration:
   ```bash
   wrangler d1 execute snacklist-db --file=migrations/0001_init.sql
   ```

4. Set secrets:
   ```bash
   wrangler pages secret put GITHUB_CLIENT_ID
   wrangler pages secret put GITHUB_CLIENT_SECRET
   wrangler pages secret put JWT_SECRET
   ```
   For JWT_SECRET, generate a random 32+ char string:
   ```bash
   openssl rand -hex 32
   ```

5. For local development, create `.dev.vars`:
   ```
   GITHUB_CLIENT_ID=your_client_id
   GITHUB_CLIENT_SECRET=your_client_secret
   JWT_SECRET=local-dev-secret-at-least-32-characters
   SITE_URL=http://localhost:8788
   ```
```

- [ ] **Step 2: Commit**

```bash
git add docs/USER-ACTION-ITEMS.md
git commit -m "docs: add GitHub OAuth App and D1 setup instructions"
```

---

### Task 10: Integration Testing and Final Verification

- [ ] **Step 1: Run all unit tests**

Run: `node --test tests/auth.test.js tests/bookmarks-api.test.js tests/api.test.js`
Expected: All tests PASS

- [ ] **Step 2: Run local dev server**

Run: `wrangler pages dev public/ --d1=DB=snacklist-db`

If wrangler prompts to create a local D1, accept. Then execute the migration:
```bash
wrangler d1 execute snacklist-db --local --file=migrations/0001_init.sql
```

- [ ] **Step 3: Manual verification checklist**

1. Open `http://localhost:8788` in browser
2. Verify all existing pages work (trending, archive, analytics, bookmarks)
3. Verify "Sign in" button appears in nav
4. Verify anonymous bookmarks still work (watch/unwatch, export/import)
5. If `.dev.vars` is configured with a real GitHub OAuth app:
   - Click "Sign in" → redirects to GitHub
   - Authorize → redirects back with avatar in nav
   - Add bookmarks → sync indicator shows
   - Click avatar → dropdown with "Sign out"
   - Sign out → reverts to anonymous UI, local bookmarks preserved

- [ ] **Step 4: Final commit with all changes**

If any fixes were needed during testing, commit them:
```bash
git add -A
git commit -m "fix: integration testing fixes for auth and bookmark sync"
```
