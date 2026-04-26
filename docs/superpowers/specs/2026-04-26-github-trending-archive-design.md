# GitHub Trending Archive — Design Spec

## Overview

A public-facing website that archives GitHub's daily and weekly trending repositories across all 50+ languages, providing historical browsing, frequency/streak analytics, and language trend insights. Hosted entirely on free-tier infrastructure.

## Architecture

```
GitHub Trending Page ──► GitHub Actions (12h cron) ──► Cloudflare R2 ──► Pages Functions ──► Static SPA
     (scrape)              (Node.js scraper)          (JSON archive)      (API proxy)      (vanilla JS)
```

### Stack

| Layer | Technology | Free Tier Limit | Estimated Usage |
|-------|-----------|----------------|-----------------|
| Scraper | GitHub Actions cron (private repo) | 2,000 min/mo (2x multiplier) | ~720 min/mo (36%) |
| Storage | Cloudflare R2 | 10GB, 1M writes/mo, 10M reads/mo | ~2-3GB/yr, ~6K writes/mo |
| API | Cloudflare Pages Functions | 100K invocations/day | Depends on traffic |
| Frontend | Cloudflare Pages (static) | Unlimited requests/bandwidth | Unlimited |
| Charts | uPlot (~10KB) | Open source | N/A |

## Data Source: Scraping GitHub Trending

GitHub has no official trending API. The trending page at `github.com/trending` is scraped directly.

### URLs scraped per run

- `github.com/trending?since=daily` (all languages)
- `github.com/trending?since=weekly` (all languages)
- `github.com/trending/{language}?since=daily` for each of 50+ languages
- `github.com/trending/{language}?since=weekly` for each of 50+ languages

Total: ~100-110 HTTP requests per run.

### Rate limiting

1-2 second delay between requests to avoid blocks. Total runtime per scrape: ~3 minutes.

### Data extracted per repo

| Field | Source |
|-------|--------|
| rank | Position on the page (1-25) |
| name | Repository full name (author/repo) |
| url | GitHub URL |
| description | Repo description text |
| language | Primary language |
| languageColor | Language color hex from the dot element |
| stars | Total star count |
| forks | Total fork count |
| todayStars | Stars gained in the period ("N stars today/this week") |
| builtBy | Array of contributor avatars (username, avatar URL) |

### Scraper implementation

Node.js script using `cheerio` for HTML parsing. No headless browser required — the trending page is server-rendered HTML.

## R2 Storage Structure

```
trending-archive/
├── snapshots/
│   ├── 2026-04-26/
│   │   ├── daily-all.json
│   │   ├── daily-python.json
│   │   ├── daily-typescript.json
│   │   ├── weekly-all.json
│   │   ├── weekly-python.json
│   │   └── ... (one file per language × period)
│   ├── 2026-04-25/
│   │   └── ...
├── analytics/
│   ├── frequency.json        # Repo → count of appearances on trending
│   ├── streaks.json           # Current and longest consecutive trending streaks
│   ├── language-trends.json   # Per-language trending count over time (daily buckets)
│   └── summary.json           # Aggregate stats
├── index.json                 # Available dates, language list, last updated timestamp
```

### Snapshot file format

```json
{
  "date": "2026-04-26",
  "period": "daily",
  "language": "all",
  "fetchedAt": "2026-04-26T12:00:00Z",
  "repos": [
    {
      "rank": 1,
      "name": "author/repo",
      "url": "https://github.com/author/repo",
      "description": "A description",
      "language": "Python",
      "languageColor": "#3572A5",
      "stars": 45000,
      "forks": 1200,
      "todayStars": 1234,
      "builtBy": [
        { "username": "user1", "avatar": "https://avatars.githubusercontent.com/..." }
      ]
    }
  ]
}
```

### Analytics file formats

**frequency.json**
```json
{
  "computedAt": "2026-04-26T12:00:00Z",
  "window": "90d",
  "repos": [
    { "name": "author/repo", "count": 45, "lastSeen": "2026-04-26", "firstSeen": "2026-02-01" }
  ]
}
```

**streaks.json**
```json
{
  "computedAt": "2026-04-26T12:00:00Z",
  "current": [
    { "name": "author/repo", "streak": 12, "since": "2026-04-14" }
  ],
  "allTime": [
    { "name": "author/repo", "longestStreak": 30, "from": "2026-01-01", "to": "2026-01-30" }
  ]
}
```

**language-trends.json**
```json
{
  "computedAt": "2026-04-26T12:00:00Z",
  "window": "90d",
  "trends": {
    "Python": [{ "date": "2026-04-26", "count": 8 }, { "date": "2026-04-25", "count": 6 }],
    "Rust": [{ "date": "2026-04-26", "count": 5 }]
  }
}
```

**summary.json**
```json
{
  "totalReposTracked": 2847,
  "daysArchived": 142,
  "languagesTracked": 53,
  "lastUpdated": "2026-04-26T12:00:00Z",
  "oldestSnapshot": "2026-01-01"
}
```

**index.json**
```json
{
  "lastUpdated": "2026-04-26T12:00:00Z",
  "availableDates": ["2026-04-26", "2026-04-25", "..."],
  "languages": ["python", "javascript", "typescript", "rust", "go", "..."]
}
```

## GitHub Actions Workflow

**Schedule**: Every 12 hours (`0 0,12 * * *`)

**Steps**:
1. Checkout repo
2. Install dependencies (`cheerio`, `@aws-sdk/client-s3`)
3. Run scraper script — fetches all trending pages, parses HTML
4. Upload snapshot JSONs to R2
5. Download last 90 days of snapshots from R2
6. Recompute analytics (frequency, streaks, language trends, summary)
7. Upload analytics JSONs to R2
8. Update index.json in R2

**Secrets required**:
- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`

## Pages Functions (API Layer)

```
functions/
├── api/
│   ├── trending.js      # GET /api/trending?period=daily&lang=all&date=2026-04-26
│   ├── archive.js       # GET /api/archive?from=2026-04-01&to=2026-04-26
│   ├── analytics.js     # GET /api/analytics?type=frequency|streaks|languages
│   └── index.js         # GET /api/index
```

Each function reads from R2 and returns JSON. No computation at request time.

R2 binding configured in `wrangler.toml`:
```toml
[[r2_buckets]]
binding = "ARCHIVE_BUCKET"
bucket_name = "github-trending-archive"
```

### Response caching

Pages Functions set `Cache-Control: public, max-age=1800` (30 min) on responses. Data only changes every 12h so aggressive caching is safe.

## Frontend

### Tech

Vanilla HTML, CSS, JavaScript. No build step. Static files served from Cloudflare Pages.

Charts rendered with uPlot (~10KB gzipped) for language trends and frequency visualizations.

### Pages

**1. Trending (Home)** `/`
- Period toggle: Daily / Weekly
- Language filter dropdown (50+ languages)
- Repo list: rank, name, description, language badge, stars, forks, star delta
- "Last updated Xh ago" indicator + manual refresh button
- Top stats bar: total repos tracked, days archived, languages monitored

**2. Archive** `/archive`
- Calendar date picker
- Same language filter + period toggle as home
- Shows trending snapshot for selected date
- Compare two dates side-by-side (stretch goal — implement if time permits)

**3. Analytics** `/analytics`
- Frequency chart: most frequently trending repos (bar chart, last 90 days)
- Streak board: repos with longest consecutive trending streaks
- Language trends: line chart of language dominance over last 90 days
- Rising/falling: repos appearing/disappearing from trending recently

### Design

- Light analytics dashboard aesthetic
- Stat cards at top of every page
- Clean typography, generous spacing
- Responsive (mobile-friendly)
- Color palette: white/gray backgrounds, blue accents, green for positive deltas

## Project Structure

```
snacklist/
├── public/                    # Static frontend (served by Pages)
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   ├── js/
│   │   ├── app.js             # Router, main app logic
│   │   ├── trending.js        # Trending page
│   │   ├── archive.js         # Archive page
│   │   ├── analytics.js       # Analytics page
│   │   └── vendor/
│   │       └── uplot.min.js
│   └── assets/
├── functions/                 # Pages Functions (API)
│   └── api/
│       ├── trending.js
│       ├── archive.js
│       ├── analytics.js
│       └── index.js
├── scripts/                   # Scraper (runs in GitHub Actions)
│   ├── scrape.js              # Main scraper
│   ├── parse.js               # HTML parsing with cheerio
│   ├── upload.js              # R2 upload logic
│   └── compute-analytics.js   # Analytics recomputation
├── .github/
│   └── workflows/
│       └── scrape.yml         # Cron workflow
├── wrangler.toml
└── package.json
```

## Error Handling

- **Scraper failures**: GitHub may rate-limit or change HTML structure. The Actions workflow logs errors but continues with whatever it successfully scraped. Partial snapshots are still saved.
- **R2 unavailable**: Functions return 503 with a "try again later" message.
- **Empty archive**: Frontend shows an onboarding state ("No data yet — first scrape runs at next scheduled time").

## Deployment

1. Create R2 bucket via `wrangler r2 bucket create github-trending-archive`
2. Configure `wrangler.toml` with R2 binding
3. Deploy Pages project: `wrangler pages deploy public/` or connect GitHub repo to Cloudflare Pages dashboard
4. Add GitHub repo secrets for R2 credentials
5. Push — GitHub Actions cron starts populating data, Pages serves the frontend
