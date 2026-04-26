import { scrapeAll } from "./scrape.js";

const DEV_URL = "http://localhost:8788";

async function putR2(key, data) {
  const res = await fetch(`${DEV_URL}/api/_seed?key=${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PUT ${key} failed: ${res.status} ${text}`);
  }
}

async function main() {
  console.log("Scraping GitHub trending for local seed...");

  const dailyHtml = await fetch("https://github.com/trending?since=daily", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    },
  }).then((r) => r.text());

  const weeklyHtml = await fetch("https://github.com/trending?since=weekly", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    },
  }).then((r) => r.text());

  const { parseRepos } = await import("./scrape.js");
  const today = new Date().toISOString().split("T")[0];

  const dailyData = parseRepos(dailyHtml, "daily", "all");
  const weeklyData = parseRepos(weeklyHtml, "weekly", "all");

  console.log(`Daily: ${dailyData.repos.length} repos, Weekly: ${weeklyData.repos.length} repos`);

  await putR2(`snapshots/${today}/daily-all.json`, dailyData);
  await putR2(`snapshots/${today}/weekly-all.json`, weeklyData);

  const langs = new Set();
  for (const r of [...dailyData.repos, ...weeklyData.repos]) {
    if (r.language) langs.add(r.language.toLowerCase());
  }

  const summary = {
    totalReposTracked: new Set([...dailyData.repos, ...weeklyData.repos].map((r) => r.name)).size,
    daysArchived: 1,
    languagesTracked: langs.size,
    lastUpdated: new Date().toISOString(),
    oldestSnapshot: today,
  };

  const index = {
    lastUpdated: new Date().toISOString(),
    availableDates: [today],
    languages: [...langs].sort(),
  };

  const frequency = {
    computedAt: new Date().toISOString(),
    window: "90d",
    repos: dailyData.repos.map((r) => ({
      name: r.name,
      count: 1,
      firstSeen: today,
      lastSeen: today,
    })),
  };

  const streaks = {
    computedAt: new Date().toISOString(),
    current: [],
    allTime: [],
  };

  const langTrends = {
    computedAt: new Date().toISOString(),
    window: "90d",
    trends: {},
  };
  for (const r of dailyData.repos) {
    if (r.language) {
      if (!langTrends.trends[r.language]) langTrends.trends[r.language] = [];
      const existing = langTrends.trends[r.language].find((e) => e.date === today);
      if (existing) existing.count++;
      else langTrends.trends[r.language].push({ date: today, count: 1 });
    }
  }

  await Promise.all([
    putR2("analytics/summary.json", summary),
    putR2("analytics/frequency.json", frequency),
    putR2("analytics/streaks.json", streaks),
    putR2("analytics/language-trends.json", langTrends),
    putR2("index.json", index),
  ]);

  console.log("Local R2 seeded successfully!");
  console.log(`Open http://localhost:8788 to see the site`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
