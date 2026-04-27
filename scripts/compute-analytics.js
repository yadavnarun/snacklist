import { listKeys, getJSON, uploadJSON } from "./upload.js";

export async function computeAnalytics() {
  console.log("Computing analytics...");

  const snapshotKeys = await listKeys("snapshots/");

  const dateSet = new Set();
  for (const key of snapshotKeys) {
    const match = key.match(/^snapshots\/(\d{4}-\d{2}-\d{2})\//);
    if (match) dateSet.add(match[1]);
  }
  const allDates = [...dateSet].sort().reverse();
  const recentDates = allDates.slice(0, 90);

  const repoAppearances = new Map();
  const languageDayCounts = new Map();
  const languageColors = new Map();
  const dailyAllByDate = new Map();

  for (const date of recentDates) {
    const dailyAllKey = `snapshots/${date}/daily-all.json`;
    const data = await getJSON(dailyAllKey);
    if (!data?.repos) continue;

    dailyAllByDate.set(date, data.repos);

    for (const repo of data.repos) {
      const entry = repoAppearances.get(repo.name) || {
        name: repo.name,
        count: 0,
        firstSeen: date,
        lastSeen: date,
        description: repo.description,
        language: repo.language,
        maxStars: 0,
        firstStars: repo.stars || 0,
        latestStars: repo.stars || 0,
        dates: [],
      };
      entry.count++;
      entry.dates.push(date);
      entry.lastSeen = date > entry.lastSeen ? date : entry.lastSeen;
      if (date < entry.firstSeen) {
        entry.firstSeen = date;
        entry.firstStars = repo.stars || 0;
      }
      if (date >= entry.lastSeen) {
        entry.latestStars = repo.stars || 0;
      }
      entry.maxStars = Math.max(entry.maxStars, repo.todayStars || 0);
      if (repo.description) entry.description = repo.description;
      if (repo.language) entry.language = repo.language;
      repoAppearances.set(repo.name, entry);

      if (repo.language) {
        const langKey = repo.language;
        if (!languageDayCounts.has(langKey)) languageDayCounts.set(langKey, new Map());
        const dayCounts = languageDayCounts.get(langKey);
        dayCounts.set(date, (dayCounts.get(date) || 0) + 1);
        if (repo.languageColor && !languageColors.has(langKey)) {
          languageColors.set(langKey, repo.languageColor);
        }
      }
    }
  }

  const frequency = {
    computedAt: new Date().toISOString(),
    window: "90d",
    repos: [...repoAppearances.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 200),
  };

  const streaks = computeStreaks(dailyAllByDate, recentDates);

  const trends = {};
  for (const [lang, dayCounts] of languageDayCounts) {
    trends[lang] = [...dayCounts.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const languageTrends = {
    computedAt: new Date().toISOString(),
    window: "90d",
    trends,
    colors: Object.fromEntries(languageColors),
  };

  const allRepoNames = new Set();
  for (const repos of dailyAllByDate.values()) {
    for (const r of repos) allRepoNames.add(r.name);
  }
  const summary = {
    totalReposTracked: allRepoNames.size,
    daysArchived: allDates.length,
    languagesTracked: languageDayCounts.size,
    lastUpdated: new Date().toISOString(),
    oldestSnapshot: allDates[allDates.length - 1] || null,
  };

  const languages = new Set();
  for (const key of snapshotKeys) {
    const match = key.match(/daily-(.+)\.json$/);
    if (match && match[1] !== "all") languages.add(match[1]);
  }
  const index = {
    lastUpdated: new Date().toISOString(),
    availableDates: allDates,
    languages: [...languages].sort(),
  };

  await Promise.all([
    uploadJSON("analytics/frequency.json", frequency),
    uploadJSON("analytics/streaks.json", streaks),
    uploadJSON("analytics/language-trends.json", languageTrends),
    uploadJSON("analytics/summary.json", summary),
    uploadJSON("index.json", index),
  ]);

  console.log(`Analytics computed: ${allRepoNames.size} repos, ${allDates.length} days, ${languages.size} languages`);
}

function computeStreaks(dailyAllByDate, sortedDates) {
  const dates = [...sortedDates].sort();
  const repoStreaks = new Map();

  for (const date of dates) {
    const repos = dailyAllByDate.get(date);
    if (!repos) continue;
    const todayNames = new Set(repos.map((r) => r.name));

    for (const name of todayNames) {
      if (!repoStreaks.has(name)) {
        repoStreaks.set(name, { currentStreak: 0, currentStart: date, longest: 0, longestFrom: date, longestTo: date, lastDate: null });
      }
      const s = repoStreaks.get(name);
      if (s.lastDate && isConsecutive(s.lastDate, date)) {
        s.currentStreak++;
      } else {
        s.currentStreak = 1;
        s.currentStart = date;
      }
      if (s.currentStreak > s.longest) {
        s.longest = s.currentStreak;
        s.longestFrom = s.currentStart;
        s.longestTo = date;
      }
      s.lastDate = date;
    }
  }

  const latestDate = dates[dates.length - 1];
  const current = [];
  const allTime = [];

  for (const [name, s] of repoStreaks) {
    if (s.lastDate === latestDate && s.currentStreak >= 2) {
      current.push({ name, streak: s.currentStreak, since: s.currentStart });
    }
    if (s.longest >= 3) {
      allTime.push({ name, longestStreak: s.longest, from: s.longestFrom, to: s.longestTo });
    }
  }

  return {
    computedAt: new Date().toISOString(),
    current: current.sort((a, b) => b.streak - a.streak).slice(0, 50),
    allTime: allTime.sort((a, b) => b.longestStreak - a.longestStreak).slice(0, 50),
  };
}

function isConsecutive(dateA, dateB) {
  const a = new Date(dateA);
  const b = new Date(dateB);
  const diff = (b - a) / (1000 * 60 * 60 * 24);
  return diff === 1;
}
