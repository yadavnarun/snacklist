<a href="https://snacklist.narun.in">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/banner-dark.webp">
    <img alt="Snacklist: GitHub Trending forgets yesterday. Snacklist keeps every list, every day." src="docs/media/banner-light.webp" width="100%">
  </picture>
</a>

<p align="center">
  <a href="https://snacklist.narun.in"><b>Open Snacklist</b></a>
  &nbsp;·&nbsp; <a href="https://snacklist.narun.in/recap">This week's recap</a>
  &nbsp;·&nbsp; <a href="https://snacklist.narun.in/insights">Insights</a>
  &nbsp;·&nbsp; <a href="#-open-data">API &amp; RSS</a>
  &nbsp;·&nbsp; <a href="#%EF%B8%8F-run-it-yourself">Self-host</a>
</p>

<p align="center">
  <a href="https://snacklist.narun.in/archive"><img alt="Days archived" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fsnacklist.narun.in%2Fapi%2Fanalytics%3Ftype%3Dsummary&query=%24.daysArchived&label=days%20archived&color=e2552f&style=flat-square"></a>
  <a href="https://snacklist.narun.in/insights?range=all"><img alt="Repos tracked" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fsnacklist.narun.in%2Fapi%2Fanalytics%3Ftype%3Dsummary&query=%24.totalReposTracked&label=repos%20tracked&color=e2552f&style=flat-square"></a>
  <a href="https://snacklist.narun.in/lang"><img alt="Languages" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fsnacklist.narun.in%2Fapi%2Fanalytics%3Ftype%3Dsummary&query=%24.languagesTracked&label=languages&color=e2552f&style=flat-square"></a>
  <a href="https://snacklist.narun.in/api/health"><img alt="Last scrape" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fsnacklist.narun.in%2Fapi%2Fhealth&query=%24.status&label=last%20scrape&color=3fa66b&style=flat-square"></a>
  <br>
  <img alt="Vanilla JS, no build step" src="https://img.shields.io/badge/vanilla%20JS-no%20build%20step-2b2420?style=flat-square">
  <img alt="Runs on Cloudflare free tier" src="https://img.shields.io/badge/Cloudflare-free%20tier-f38020?style=flat-square&logo=cloudflare&logoColor=white">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2b2420?style=flat-square"></a>
</p>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/today-dark.webp">
  <img alt="Today's GitHub Trending list in Snacklist, with star velocity, streak badges and language mix" src="docs/media/today-light.webp" width="100%">
</picture>

<br>

GitHub's Trending page is a live feed with no memory: once a repo drops off, its run is gone.
Snacklist scrapes every list (all languages, daily and weekly) and keeps all of it. You can open any
past day, see which repos keep coming back, catch breakouts early, and save the good ones.

## ✨ A quick tour

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/repo-dark.webp">
        <img alt="Repository history page" src="docs/media/repo-light.webp">
      </picture>
      <h3>📈 Every repo has a history</h3>
      Every day a repo has trended, the stars it gained each day, its best rank and its longest
      run. Each repo also gets a badge you can put in its README.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/insights-dark.webp">
        <img alt="Insights page" src="docs/media/insights-light.webp">
      </picture>
      <h3>🏆 Insights</h3>
      A hall of fame, live streaks, breakouts, newcomers, and language share over
      7, 30 or 90 days, or all time.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/archive-dark.webp">
        <img alt="Archive calendar" src="docs/media/archive-light.webp">
      </picture>
      <h3>🗓️ The whole archive</h3>
      A calendar of every snapshot, shaded by stars gained. Step through days with
      <kbd>[</kbd> and <kbd>]</kbd>, or use the arrow keys on the calendar.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/recap-dark.webp">
        <img alt="Weekly recap" src="docs/media/recap-light.webp">
      </picture>
      <h3>📰 Weekly recap</h3>
      Newcomers, the repos that wouldn't leave, the biggest days, how the language mix shifted, and
      who dropped off. One page per ISO week, plus an RSS feed.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/lang-dark.webp">
        <img alt="Language page" src="docs/media/lang-light.webp">
      </picture>
      <h3>🧭 Language pages</h3>
      <code>/lang/rust</code>, <code>/lang/c%23</code>, and so on: an all-time leaderboard, the
      language's share of the daily list over time, and today's list.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/palette-dark.webp">
        <img alt="Command palette search" src="docs/media/palette-light.webp">
      </picture>
      <h3>⌨️ Keyboard first</h3>
      <kbd>⌘</kbd><kbd>K</kbd> searches every repo that has ever trended. <kbd>j</kbd>/<kbd>k</kbd> move through
      the list, <kbd>o</kbd> opens, <kbd>s</kbd> saves, and <kbd>?</kbd> shows the rest.
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/phone-today-dark.webp"><img alt="Today on a phone" src="docs/media/phone-today-light.webp"></picture></td>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/phone-repo-dark.webp"><img alt="Repo history on a phone" src="docs/media/phone-repo-light.webp"></picture></td>
    <td width="50%" valign="middle">
      <h3>📱 Built for phones too</h3>
      It's an installable PWA with a bottom tab bar and large touch targets, and it works offline.
      It follows your system's light or dark theme.
      <br><br>
      <h3>🔖 Saved, synced to GitHub</h3>
      Bookmarks work without an account. Sign in and they sync to a <code>snacklist</code> star
      list on your GitHub profile, and saved repos that are trending today are called out first.
    </td>
  </tr>
</table>

## 🏅 Put it in your README

Every repo that has ever trended gets a live badge showing how long it has been on Trending:

[![Trending on Snacklist](https://snacklist.narun.in/badge/obra/superpowers.svg)](https://snacklist.narun.in/repo/obra/superpowers)

```md
[![Trending on Snacklist](https://snacklist.narun.in/badge/OWNER/REPO.svg)](https://snacklist.narun.in/repo/OWNER/REPO)
```

The badge updates on its own, and every repo page has a one-click "Copy Markdown" button.

## 📡 Open data

Every list is public. Read endpoints are CORS-enabled and edge-cached, and need no key.

```bash
curl "https://snacklist.narun.in/api/trending?date=2026-12-01&lang=rust"   # one day's list
curl "https://snacklist.narun.in/api/repo?name=obra/superpowers"            # a repo's full history
```

Subscribe in any feed reader: [`/api/feed?lang=rust&period=weekly`](https://snacklist.narun.in/api/feed?lang=rust&period=weekly)
(the latest list) or [`/api/recap-feed`](https://snacklist.narun.in/api/recap-feed) (one post per week).

<details>
<summary><b>All endpoints</b></summary>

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

</details>

## ⚙️ How it works

```mermaid
flowchart LR
  cron(["⏰ GitHub Actions<br/>every 6h, skips once the day is done"]) --> scrape["scripts/run.js<br/>scrape all + per-language,<br/>daily + weekly"]
  scrape --> r2[("🪣 R2<br/>snapshots/YYYY-MM-DD/*.json<br/>analytics/*.json")]
  r2 --> fn["⚡ Pages Functions<br/>JSON API · RSS · badges<br/>server-rendered page meta"]
  d1[("🗄️ D1<br/>users · bookmarks")] <--> fn
  fn --> app["🖥️ public/<br/>vanilla ES modules<br/>no framework, no build"]
  gh["GitHub OAuth + star lists"] <--> fn

  classDef accent fill:#e2552f,stroke:#e2552f,color:#fff
  classDef store fill:#2b2420,stroke:#4a3830,color:#f0e4de
  class cron,app accent
  class r2,d1 store
```

**The whole thing runs on free tiers:** Cloudflare Pages (static files plus Functions), R2 for
snapshots, D1 for accounts and bookmarks, and GitHub Actions for the scraper. There's no server, no
framework, and no bundler. The app is plain ES modules that you can read in DevTools.

| Path | What lives there |
| --- | --- |
| `public/` | The app. `js/main.js` is the entry point; `js/lib/` holds pure helpers that are unit-tested under Node. |
| `functions/` | The read API over R2, authenticated bookmark endpoints, page shells and security middleware. |
| `scripts/` | The scraper, analytics (`analytics-core.js` is pure and tested), R2 upload, local seeder, smoke test and screenshots. |
| `migrations/` | The D1 schema. |
| `tests/` | `node --test` suites. No test framework. |

## 🛠️ Run it yourself

Requires Node 22+ and nothing else.

```bash
npm ci
npm run dev:migrate     # create the local D1 tables
npm run dev             # http://localhost:8788
npm run seed            # in another terminal: real "today" + 30 days of synthetic history
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests for the scraper, analytics, API, security and formatting |
| `npm run smoke` | Headless Chrome visits every route at phone and desktop widths. Fails on console or CSP errors, blank views and horizontal overflow |
| `npm run screenshots` | Regenerates this README's banner and screenshots from a running site (`BASE=…`) |

`npm run seed` writes only to the **local** dev bucket, through `/api/_seed`, which refuses any
request not addressed to `localhost`. History before today is synthetic, so the Archive and
Insights pages have something to show.

<details>
<summary><b>Sign-in locally</b></summary>

Sign-in is optional. To try it, create a GitHub OAuth App with the callback
`http://localhost:8788/api/auth/callback` and put this in `.dev.vars` (gitignored):

```
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
JWT_SECRET=<openssl rand -hex 32>
```

</details>

<details>
<summary><b>Deploy your own</b></summary>

1. Create an R2 bucket and a D1 database, then update `wrangler.toml`.
2. Apply migrations: `npx wrangler d1 migrations apply snacklist-db --remote`.
3. Set the Pages secrets `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `JWT_SECRET`. Optionally set
   `SITE_URL` (the canonical origin; otherwise the request origin is used) and `TOKEN_ENCRYPTION_KEY`
   (otherwise derived from `JWT_SECRET`).
4. Set the repo secrets for the scraper: `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`.
5. Run `npm run deploy`.

</details>

<details>
<summary><b>Security</b></summary>

- GitHub access tokens are encrypted at rest (AES-256-GCM) in D1.
- Sessions are HMAC-signed JWTs in `HttpOnly; Secure; SameSite=Lax` cookies, and OAuth uses a `state` cookie.
- The OAuth app asks for `public_repo` (needed to star) and `user` (needed for star lists).
  Unsaving a repo removes it from the `snacklist` list only. Your star and your other lists are left alone.
- All page rendering goes through an auto-escaping template tag (`public/js/lib/dom.js`).
- Every response gets a strict CSP (no inline scripts, `script-src 'self'`), HSTS, nosniff and
  `frame-ancestors 'none'`. Static files get them from `public/_headers` and Functions from
  `functions/_middleware.js`. A test keeps both in sync with `functions/lib/security-headers.js`.
- HTML responses get a fresh CSP nonce. Our own scripts don't use it; Cloudflare copies it onto the
  bot-detection snippet it injects (Bot Fight Mode), which would otherwise be blocked.
- `public/_routes.json` sends HTML and Functions through the middleware. `/js`, `/css` and `/assets`
  are excluded, so static assets never count against the Functions quota.
- API calls that change state reject cross-origin `Origin` headers (CSRF protection). GitHub
  star-list updates are refused if a list can't be read completely, so your other list memberships
  are never dropped.
- `npm audit`: the remaining moderate `css-what` advisories only affect parsing untrusted CSS
  selectors, and the scraper uses fixed selectors. This is accepted until cheerio ships the fixed major version.

Found a vulnerability? Please open a private security advisory on GitHub instead of an issue.

</details>

## License

[MIT](LICENSE). Trending data belongs to GitHub and the respective repository owners.

<p align="center"><sub>Made for people who check GitHub Trending a little too often.</sub></p>
