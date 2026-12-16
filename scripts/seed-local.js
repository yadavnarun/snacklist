// Seeds the LOCAL dev R2 bucket (via the localhost-only /api/_seed endpoint) with realistic data.
//
//   npm run seed              # today's real trending + 30 days of synthetic history
//   npm run seed -- --days 60
//
// History before today is SYNTHETIC: it is derived from today's real repos so the Archive and
// Insights pages have something to show locally. It never touches production storage.

import { parseRepos } from "./scrape.js";
import { buildAnalytics } from "./analytics-core.js";

const DEV_URL = process.env.DEV_URL || "http://localhost:8788";
const days = Number(process.argv[process.argv.indexOf("--days") + 1]) || 30;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36";

async function putR2(key, data) {
  const res = await fetch(`${DEV_URL}/api/_seed?key=${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`PUT ${key} failed: ${res.status} ${await res.text()}`);
}

async function scrape(period) {
  const html = await fetch(`https://github.com/trending?since=${period}`, { headers: { "User-Agent": UA } }).then((r) => r.text());
  return parseRepos(html, period, "all");
}

// Deterministic PRNG so repeated seeds look the same.
function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function isoDaysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().split("T")[0];
}

function synthDay(pool, date, rand, period) {
  // Each repo has a "popularity" that makes some recur for long streaks and others appear once.
  const picked = pool
    .map((r, i) => ({ r, score: rand() * 2 + (1 - i / pool.length) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12 + Math.floor(rand() * 13));
  return {
    date,
    period,
    language: "all",
    fetchedAt: `${date}T12:00:00.000Z`,
    repos: picked.map(({ r }, i) => ({
      ...r,
      rank: i + 1,
      stars: Math.max(10, Math.round(r.stars * (0.85 + rand() * 0.15))),
      todayStars: Math.max(5, Math.round((r.todayStars || 50) * (0.3 + rand() * 1.2) * (period === "weekly" ? 4 : 1))),
    })),
  };
}

function byLanguage(snapshot) {
  const groups = new Map();
  for (const r of snapshot.repos) {
    if (!r.language) continue;
    const slug = r.language.toLowerCase();
    if (!groups.has(slug)) groups.set(slug, []);
    groups.get(slug).push(r);
  }
  return [...groups].map(([slug, repos]) => [slug, { ...snapshot, language: slug, repos: repos.map((r, i) => ({ ...r, rank: i + 1 })) }]);
}

async function main() {
  console.log("Scraping today's GitHub trending...");
  const [daily, weekly] = await Promise.all([scrape("daily"), scrape("weekly")]);
  console.log(`Daily: ${daily.repos.length} repos, Weekly: ${weekly.repos.length} repos`);

  const pool = [...new Map([...daily.repos, ...weekly.repos].map((r) => [r.name, r])).values()];
  const rand = rng(42);
  const snapshots = new Map(); // key -> data
  const dailyAllByDate = new Map();

  for (let n = days - 1; n >= 0; n--) {
    const date = isoDaysAgo(n);
    const d = n === 0 ? { ...daily, date } : synthDay(pool, date, rand, "daily");
    const w = n === 0 ? { ...weekly, date } : synthDay(pool, date, rand, "weekly");
    if (n !== 0 && rand() < 0.08) continue; // simulate the odd missed scrape
    dailyAllByDate.set(date, d.repos);
    for (const [period, snap] of [["daily", d], ["weekly", w]]) {
      snapshots.set(`snapshots/${date}/${period}-all.json`, snap);
      for (const [slug, s] of byLanguage(snap)) snapshots.set(`snapshots/${date}/${period}-${slug}.json`, s);
    }
  }

  const allDates = [...dailyAllByDate.keys()].sort().reverse();
  const languages = [...new Set([...snapshots.keys()].map((k) => k.match(/daily-(.+)\.json$/)?.[1]).filter((l) => l && l !== "all"))].sort();
  const out = buildAnalytics(dailyAllByDate, { allDates, languages });

  const entries = [
    ...snapshots,
    ["analytics/frequency.json", out.frequency],
    ["analytics/streaks.json", out.streaks],
    ["analytics/language-trends.json", out.languageTrends],
    ["analytics/summary.json", out.summary],
    ["index.json", out.index],
    ["health.json", { lastScrape: new Date().toISOString(), status: "ok", languages }],
  ];
  for (let i = 0; i < entries.length; i += 20) {
    await Promise.all(entries.slice(i, i + 20).map(([k, v]) => putR2(k, v)));
  }

  console.log(`Seeded ${entries.length} objects (${allDates.length} days, ${languages.length} languages).`);
  console.log(`Open ${DEV_URL}`);
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  console.error(`Is the dev server running? Start it with: npm run dev`);
  process.exit(1);
});
