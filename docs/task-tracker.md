# Task Tracker

TBD list only. Completed tasks move to `docs/done-tasks.md`.
Read ONLY this file before each iteration. Check done-tasks.md only if unsure whether something was already done.

## TBD

- Real streak/new badges on weekly lists (currently daily-only)
- OG images: PNG renderer exceeds comfortable free-tier Worker size; revisit (pre-render in the scrape job?)
- Cloudflare zone Browser Cache TTL -> "Respect Existing Headers" (user decision; see USER-ACTION-ITEMS)
- Logout does not revoke the JWT server-side (expires naturally); add a token version in D1 if needed
- Bookmark names are case-sensitive (GitHub renames/case changes create duplicates)
- Re-scraping a date can leave stale per-language files from the earlier run
- css-what moderate advisories (via cheerio) - bump when cheerio moves to css-what 8
- After the next scheduled scrape writes days.json/names.json/history shards: `BASE=https://snacklist.narun.in npm run screenshots` (shaded archive calendar, all-time insights, best rank on repo page) and commit docs/media
- CI smoke against production once Bot Fight Mode is resolved (USER-ACTION-ITEMS #3)
