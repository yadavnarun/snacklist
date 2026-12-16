# Action items requiring manual steps

Things only the owner can do (dashboards without an API, or decisions about production settings).

## Pending

### 1. Confirm the old R2 API token was rotated
An R2 token was once pasted into a chat log (never committed; the git history was scanned before
the repo went public). If it hasn't been rotated yet: Cloudflare → R2 → Manage R2 API Tokens →
delete it, create a replacement with the same permissions, then update the repo secrets
`R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.

### 2. Decide on Bot Fight Mode vs. the open API
Zone `narun.in` has Bot Fight Mode on. It answers requests from datacenter IPs (GitHub Actions,
scripts, some feed readers) with a `403` challenge (`cf-mitigated: challenge`), so the public
JSON/RSS API and a CI smoke test of the live site don't work from servers. On the Free plan Bot
Fight Mode can't be skipped per path; the options are to turn it off (Security → Bots) or accept
that the API is browser-only.

### 3. Review Dependabot PR #2 (`@aws-sdk/client-s3`)
It updates the R2 upload client, which no test exercises. Merge it, then run the scrape workflow by
hand (Actions → Scrape GitHub Trending → Run workflow) and check `/api/health` reports `ok`.

### 4. (Optional) Cloudflare Browser Cache TTL
Zone `narun.in` → Caching → Configuration → Browser Cache TTL is 4 hours, which overrides the
site's `Cache-Control: no-cache` for `/js` and `/css`. Set it to **Respect Existing Headers** so
browsers always revalidate app code after a deploy. (The site self-heals without this.)

## Completed

- Custom domain `snacklist.narun.in` (CNAME to the Pages project)
- GitHub OAuth app, D1 database and migrations, Pages secrets
- Repo made public; About, topics, Dependabot, secret scanning and private vulnerability reporting enabled
- Social preview set to `docs/media/social-preview.png`
