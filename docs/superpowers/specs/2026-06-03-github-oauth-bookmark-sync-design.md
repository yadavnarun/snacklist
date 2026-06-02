# GitHub OAuth + D1 Bookmark Sync

## Overview

Add GitHub OAuth login so users can sync bookmarks across devices. Bookmarks currently live in `localStorage` only. After this change, authenticated users get server-side persistence via Cloudflare D1 while anonymous usage continues unchanged.

## Goals

- Users sign in with GitHub and bookmarks sync to D1
- Existing anonymous bookmark UX is fully preserved
- Merge strategy ensures no data loss on first login
- Minimal OAuth scope (`read:user` only)
- All infrastructure stays on Cloudflare free tier

## Non-Goals

- Social features (shared lists, following)
- Bookmark metadata (notes, tags, folders)
- Real-time sync across open tabs (future consideration)

## Architecture

```
Sign-in flow:
  Browser → GET /api/auth/login → 302 github.com/login/oauth/authorize
  GitHub → GET /api/auth/callback?code=xxx
  CF Function → POST github.com/login/oauth/access_token (exchange code)
  CF Function → GET api.github.com/user (fetch profile)
  CF Function → D1 upsert user → sign JWT → Set-Cookie (httpOnly) → 302 /#/bookmarks

Authenticated requests:
  Browser → GET /api/auth/me (cookie) → JWT validated → user profile
  Browser → GET/PUT/DELETE /api/bookmarks/* (cookie) → D1 CRUD
```

## D1 Schema

```sql
CREATE TABLE users (
    github_id INTEGER PRIMARY KEY,
    username TEXT NOT NULL,
    avatar_url TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    last_login TEXT DEFAULT (datetime('now'))
);

CREATE TABLE bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    github_id INTEGER NOT NULL REFERENCES users(github_id),
    repo_name TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(github_id, repo_name)
);

CREATE INDEX idx_bookmarks_user ON bookmarks(github_id);
```

## API Endpoints

### Auth

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `/api/auth/login` | GET | No | Redirect to GitHub OAuth with state param |
| `/api/auth/callback` | GET | No | Exchange code for token, create session, redirect |
| `/api/auth/me` | GET | Yes | Return current user profile from JWT |
| `/api/auth/logout` | POST | Yes | Clear session cookie |

### Bookmarks

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `/api/bookmarks` | GET | Yes | List all bookmarks for authenticated user |
| `/api/bookmarks` | PUT | Yes | Bulk sync — accepts full bookmark array, replaces server state |
| `/api/bookmarks/:repo` | DELETE | Yes | Remove a single bookmark |

PUT `/api/bookmarks` body:
```json
{
  "bookmarks": ["facebook/react", "nodejs/node"]
}
```

GET `/api/bookmarks` response:
```json
{
  "bookmarks": [
    {"repo_name": "facebook/react", "created_at": "2026-06-03T10:00:00Z"},
    {"repo_name": "nodejs/node", "created_at": "2026-06-03T10:01:00Z"}
  ]
}
```

## Authentication Details

### JWT Structure

```json
{
  "sub": 12345678,
  "username": "octocat",
  "avatar": "https://avatars.githubusercontent.com/u/12345678",
  "iat": 1717401600,
  "exp": 1718006400
}
```

- Algorithm: HS256
- Expiry: 7 days
- Signed with `JWT_SECRET` environment variable

### Cookie

- Name: `snacklist_session`
- Flags: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`
- Domain: `snacklist.narun.in`

### OAuth State Parameter

- Random hex string generated per login request
- Stored in a short-lived cookie (`snacklist_oauth_state`, 10min TTL)
- Validated on callback to prevent CSRF

### GitHub OAuth Scope

- `read:user` — read profile info (id, username, avatar)
- No repo access, no gist access, no org access

## Sync Strategy

### First Login (merge)

1. User clicks "Sign in with GitHub"
2. OAuth flow completes, JWT cookie set
3. Frontend calls `GET /api/auth/me` to confirm auth
4. Frontend calls `GET /api/bookmarks` to fetch remote bookmarks
5. Merge: `union(localStorage bookmarks, remote bookmarks)`
6. `PUT /api/bookmarks` with merged set
7. Update localStorage with merged set
8. Re-render bookmarks page

### Ongoing (authenticated)

Every bookmark toggle:
1. Update localStorage (instant, for responsiveness)
2. Fire async `PUT /api/bookmarks` with full current list
3. On failure: queue retry, show subtle sync error indicator

### Logout

1. `POST /api/auth/logout` clears cookie
2. localStorage bookmarks remain (offline mode)
3. UI reverts to anonymous state

### Anonymous (no change)

- Bookmarks work exactly as today
- No sync, no server calls
- Login hint shown subtly (not blocking)

## Frontend Changes

### Navigation

- **Logged out**: "Sign in" button with GitHub icon in header nav
- **Logged in**: User avatar (24px circle) + username in header, dropdown with "Sign out"
- Mobile bottom nav: avatar replaces a neutral icon slot when logged in

### Bookmarks Page

- Sync status indicator: small icon near the page title
  - Synced (green check): all changes persisted
  - Syncing (spinner): PUT in flight
  - Error (yellow warning): last sync failed, click to retry
- "Signed in as @username" subtle text below controls
- Export/import still available (works with localStorage, useful for migration)

### Login Prompt

- On bookmarks page when not logged in and bookmarks.length >= 3:
  - Subtle banner: "Sign in with GitHub to sync bookmarks across devices"
  - Dismissable (stored in localStorage as `sync-hint-dismissed`)
  - Non-blocking, appears below controls

### Auth State Management

```javascript
// In appState
appState.user = null; // { github_id, username, avatar_url }

// On page load
async function checkAuth() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      appState.user = await res.json();
      await syncBookmarks();
    }
  } catch { /* anonymous mode */ }
}
```

## Security

- GitHub client secret: CF environment variable, never in client code
- JWT secret: CF environment variable, cryptographically random
- Cookie: httpOnly (no JS access), Secure (HTTPS only), SameSite=Lax
- CSRF: SameSite cookie prevents cross-origin mutation + OAuth state param
- Middleware update: allow POST/PUT/DELETE on `/api/auth/*` and `/api/bookmarks/*` only
- Rate limiting: rely on CF's built-in rate limiting for free tier
- No GitHub access token stored after login (used once to fetch profile, then discarded)

## Middleware Changes

Current middleware rejects all non-GET requests. Need to update:

- Allow POST on `/api/auth/logout`
- Allow GET on `/api/auth/login`, `/api/auth/callback`
- Allow GET, PUT on `/api/bookmarks`
- Allow DELETE on `/api/bookmarks/*`
- All other routes: keep GET-only restriction

Auth-required endpoints must validate JWT before processing.

## Infrastructure

### New Cloudflare Resources

- **D1 Database**: `snacklist-db`
- **Environment Variables**: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `JWT_SECRET`

### wrangler.toml Additions

```toml
[[d1_databases]]
binding = "DB"
database_name = "snacklist-db"
database_id = "<created-id>"
```

### Manual Setup Steps (User)

1. Create GitHub OAuth App at github.com/settings/developers
   - Homepage: `https://snacklist.narun.in`
   - Callback: `https://snacklist.narun.in/api/auth/callback`
2. Run `wrangler d1 create snacklist-db` and note the database_id
3. Set secrets: `wrangler pages secret put GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `JWT_SECRET`
4. Run D1 migration to create tables

## Service Worker Updates

- Cache strategy for `/api/auth/*`: network-only (never cache auth responses)
- Cache strategy for `/api/bookmarks/*`: network-only (always fresh)
- Existing cache rules for other `/api/*` endpoints unchanged

## Testing

- Unit tests for JWT sign/verify helpers
- Unit tests for bookmark merge logic (union, dedup)
- Integration tests for auth callback flow (mock GitHub API)
- Integration tests for bookmark CRUD endpoints
- Manual test: login on device A, add bookmark, verify on device B
- Manual test: anonymous bookmarks merge correctly on first login
- Manual test: logout preserves local bookmarks

## File Changes Summary

### New Files
- `functions/api/auth/login.js` — OAuth redirect
- `functions/api/auth/callback.js` — Code exchange + session creation
- `functions/api/auth/me.js` — Profile endpoint
- `functions/api/auth/logout.js` — Session destruction
- `functions/api/bookmarks.js` — Bookmark CRUD (GET, PUT)
- `functions/api/bookmarks/[repo].js` — Single bookmark DELETE
- `functions/lib/auth.js` — JWT helpers (sign, verify, parse cookie)
- `functions/lib/d1.js` — D1 query helpers
- `migrations/0001_init.sql` — D1 schema

### Modified Files
- `functions/api/_middleware.js` — Allow mutations on auth/bookmark routes
- `public/js/app.js` — Auth state, sync logic, login/logout UI
- `public/css/style.css` — Auth UI styles (avatar, dropdown, sync indicator, login prompt)
- `public/sw.js` — Network-only rules for auth/bookmark endpoints
- `wrangler.toml` — D1 binding
- `docs/USER-ACTION-ITEMS.md` — Add GitHub OAuth App + D1 setup steps
