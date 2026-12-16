# Snacklist

**Every GitHub Trending list, archived daily.** Browse any past day, see which repos keep
coming back, spot breakouts, and save the ones worth a look.

GitHub's own Trending page forgets yesterday. Snacklist keeps it.

- **Today**: the current daily or weekly list, filterable by language, with star velocity, "new" and streak badges
- **Archive**: a calendar of every snapshot, shaded by stars gained; step through days with `[` and `]`
- **Weekly recap** (`/recap/2026-W50`): newcomers, the repos that wouldn't leave, biggest days, language shift
  and who dropped off vs. last week; subscribe via RSS (`/api/recap-feed`)
- **Insights**: hall of fame, live streaks, breakouts, newcomers, and language share over 7/30/90 days or all time
- **Language pages** (`/lang/rust`): all-time leaderboard, share of the daily list over time, today's list
- **Repo history**: every day a repo has ever trended, stars gained each day, best rank and peak day
- **README badge**: `![Snacklist](https://your-site/badge/owner/repo.svg)` shows how long a repo has trended
- **Saved**: bookmarks that work signed-out (local) or sync to a `snacklist` star list on your GitHub account
- **Keyboard first**: `⌘K` search, `j`/`k` to move, `o` open, `s` save, `?` for the rest
- **Shareable URLs**: real paths (`/repo/owner/name`, `/archive/2026-12-01`) with server-rendered titles and
  descriptions, plus `/sitemap.xml`
- **Saved alerts**: saved repos on today's list are called out on Today and ranked first on Saved
- **Open data**: JSON API and RSS feeds per language and period (`/api/feed?lang=rust&period=weekly`)

## How it works

```
GitHub Actions cron (4 triggers/day; skips once the day is scraped)
  └─ scripts/run.js ── scrape github.com/trending (all + per language, daily + weekly)
        ├─ snapshots/YYYY-MM-DD/{period}-{lang}.json  ─┐
        └─ analytics/*.json, index.json                ├─► Cloudflare R2
                                                        │
Cloudflare Pages ── public/ (vanilla JS, no build) ◄────┤
                 └─ functions/api/* (Pages Functions) ◄─┘   + D1 (users, bookmarks)
```

Everything runs on free tiers: Pages (static + Functions), R2 (snapshots), D1 (accounts), Actions (cron).

| Path | What |
| --- | --- |
| `public/` | The app. ES modules, no framework, no build step. `js/main.js` is the entry point. |
| `public/js/lib/format.js` | Pure helpers, unit-tested under Node. |
| `functions/api/` | Read API over R2 + authenticated bookmark endpoints. |
| `functions/lib/` | Shared HTTP helpers, JWT sessions, token encryption, GitHub client. |
| `scripts/` | Scraper, analytics (`analytics-core.js` is pure + tested), R2 upload, local seeder. |
| `migrations/` | D1 schema. |

## Running locally

Requires Node 22+.

```bash
npm ci
npm run dev:migrate                # create the local D1 tables (local only)
npm run dev                        # http://localhost:8788
npm run seed                       # in another terminal: real "today" + 30 days of synthetic history
npm run smoke                      # headless-Chrome check of every route, desktop + phone
npm test
```

`npm run seed` writes only to the **local** dev bucket, through the `/api/_seed` endpoint, which
refuses any request not addressed to `localhost`. History before today is synthetic so the
Archive and Insights pages have something to show.

Sign-in is optional locally. To try it, create a GitHub OAuth App with callback
`http://localhost:8788/api/auth/callback` and put this in `.dev.vars` (gitignored):

```
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
JWT_SECRET=<openssl rand -hex 32>
```

## API

All read endpoints are public, CORS-enabled and cached.

| Endpoint | Returns |
| --- | --- |
| `GET /api/meta` | `availableDates` (newest first) and tracked `languages` |
| `GET /api/trending?date=YYYY-MM-DD&period=daily\|weekly&lang=rust` | One snapshot |
| `GET /api/archive?from=&to=&period=&lang=` | Up to 90 days of snapshots |
| `GET /api/analytics?type=summary\|frequency\|streaks\|language-trends\|days\|names` | Pre-computed analytics (90-day window; `days` and `names` cover all time) |
| `GET /api/repo?name=owner/repo` | One repo's all-time trending history |
| `GET /api/search?q=` | Repos that have ever trended |
| `GET /api/feed?lang=&period=` | RSS of the latest list |
| `GET /api/recap-feed` | RSS, one item per completed week |
| `GET /badge/owner/repo.svg` | README badge |
| `GET /api/health` | Last scrape status |

## Deploying your own

1. Create an R2 bucket and a D1 database; update `wrangler.toml`.
2. Apply migrations: `npx wrangler d1 migrations apply snacklist-db --remote`.
3. Set Pages secrets: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `JWT_SECRET`, and optionally
   `SITE_URL` (canonical origin, otherwise the request origin is used) and `TOKEN_ENCRYPTION_KEY`
   (otherwise derived from `JWT_SECRET`).
4. Set repo secrets for the scraper: `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`.
5. `npm run deploy`.

## Security notes

- GitHub access tokens are encrypted at rest (AES-256-GCM) in D1.
- Sessions are HMAC-signed JWTs in `HttpOnly; Secure; SameSite=Lax` cookies; OAuth uses a `state` cookie.
- The OAuth app asks for `public_repo` (needed to star) and `user` (needed for star lists).
  Unsaving a repo removes it from the `snacklist` list only. Your star and your other lists are left alone.
- All page rendering goes through an auto-escaping template tag (`public/js/lib/dom.js`).
- Strict CSP (no inline scripts, `script-src 'self'`), HSTS, nosniff, `frame-ancestors 'none'` on every
  response. Static files get them from `public/_headers`, Functions from `functions/_middleware.js`;
  a test keeps both in sync with `functions/lib/security-headers.js`.
- HTML responses get a fresh CSP nonce. It isn't used by our own scripts; Cloudflare copies it onto the
  bot-detection snippet it injects (Bot Fight Mode), which would otherwise be blocked.
- `public/_routes.json` sends HTML and Functions through the middleware; `/js`, `/css`, `/assets`
  are excluded so static assets never count against the Functions quota.
- State-changing API calls reject cross-origin `Origin` headers (CSRF), and GitHub star-list
  updates fail closed if a list can't be read completely, so other memberships are never dropped.
- `npm audit`: the remaining moderate `css-what` advisories only affect parsing untrusted CSS
  selectors; the scraper uses fixed selectors. Accepted until cheerio ships the fixed major.

Found a vulnerability? Please open a private security advisory on GitHub instead of an issue.

## License

[MIT](LICENSE). Trending data belongs to GitHub and the respective repository owners.
