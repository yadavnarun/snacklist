// Pure analytics computation shared by the production pipeline (compute-analytics.js)
// and the local seeder (seed-local.js). No I/O here, so it is fully unit-testable.

export const WINDOW_DAYS = 90;
export const FREQUENCY_LIMIT = 300;
export const STREAK_LIMIT = 50;

const DAY_MS = 86_400_000;

export function isConsecutive(dateA, dateB) {
  return Date.parse(`${dateB}T00:00:00Z`) - Date.parse(`${dateA}T00:00:00Z`) === DAY_MS;
}

/** Extracts the sorted (newest first) list of snapshot dates and the per-language slugs from R2 keys. */
export function indexFromKeys(keys) {
  const dates = new Set();
  const languages = new Set();
  for (const key of keys) {
    const m = key.match(/^snapshots\/(\d{4}-\d{2}-\d{2})\/(daily|weekly)-(.+)\.json$/);
    if (!m) continue;
    dates.add(m[1]);
    if (m[2] === "daily" && m[3] !== "all") languages.add(m[3]);
  }
  return { dates: [...dates].sort().reverse(), languages: [...languages].sort() };
}

/**
 * @param {Map<string, object[]>} dailyAllByDate  date -> repos of that day's daily-all snapshot
 * @param {{ allDates: string[], languages: string[], now?: Date }} opts
 */
export function buildAnalytics(dailyAllByDate, { allDates, languages, now = new Date() }) {
  const computedAt = now.toISOString();
  const window = [...dailyAllByDate.keys()].sort(); // oldest -> newest
  const repoStats = new Map();
  const langDayCounts = new Map();
  const langColors = new Map();

  for (const date of window) {
    for (const repo of dailyAllByDate.get(date) || []) {
      let e = repoStats.get(repo.name);
      if (!e) {
        e = {
          name: repo.name,
          count: 0,
          firstSeen: date,
          lastSeen: date,
          description: repo.description || "",
          language: repo.language || null,
          languageColor: repo.languageColor || null,
          firstStars: repo.stars || 0,
          latestStars: repo.stars || 0,
          maxStars: 0, // peak single-day star gain while trending
          bestRank: repo.rank || null,
          dates: [],
        };
        repoStats.set(repo.name, e);
      }
      e.count++;
      e.lastSeen = date;
      e.dates.push(date);
      e.latestStars = repo.stars || e.latestStars;
      e.maxStars = Math.max(e.maxStars, repo.todayStars || 0);
      if (repo.rank && (!e.bestRank || repo.rank < e.bestRank)) e.bestRank = repo.rank;
      if (repo.description) e.description = repo.description;
      if (repo.language) e.language = repo.language;
      if (repo.languageColor) e.languageColor = repo.languageColor;

      if (repo.language) {
        if (!langDayCounts.has(repo.language)) langDayCounts.set(repo.language, new Map());
        const days = langDayCounts.get(repo.language);
        days.set(date, (days.get(date) || 0) + 1);
        if (repo.languageColor) langColors.set(repo.language, repo.languageColor);
      }
    }
  }

  // Newest dates first in each repo's list (what the UI wants for "recent appearances").
  for (const e of repoStats.values()) e.dates.reverse();

  const frequency = {
    computedAt,
    window: `${WINDOW_DAYS}d`,
    repos: [...repoStats.values()]
      .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen) || b.maxStars - a.maxStars)
      .slice(0, FREQUENCY_LIMIT),
  };

  const trends = {};
  for (const [lang, days] of langDayCounts) {
    trends[lang] = [...days].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date));
  }

  const summary = {
    totalReposTracked: repoStats.size,
    daysArchived: allDates.length,
    languagesTracked: langDayCounts.size,
    lastUpdated: computedAt,
    oldestSnapshot: allDates[allDates.length - 1] || null,
  };

  return {
    frequency,
    streaks: { computedAt, ...computeStreaks(dailyAllByDate, window) },
    languageTrends: { computedAt, window: `${WINDOW_DAYS}d`, trends, colors: Object.fromEntries(langColors) },
    summary,
    index: { lastUpdated: computedAt, availableDates: allDates, languages },
  };
}

export function computeStreaks(dailyAllByDate, ascendingDates) {
  const state = new Map();
  for (const date of ascendingDates) {
    for (const name of new Set((dailyAllByDate.get(date) || []).map((r) => r.name))) {
      let s = state.get(name);
      if (!s) {
        s = { run: 0, start: date, longest: 0, from: date, to: date, last: null };
        state.set(name, s);
      }
      if (s.last && isConsecutive(s.last, date)) s.run++;
      else {
        s.run = 1;
        s.start = date;
      }
      if (s.run > s.longest) Object.assign(s, { longest: s.run, from: s.start, to: date });
      s.last = date;
    }
  }

  const latest = ascendingDates[ascendingDates.length - 1];
  const current = [];
  const allTime = [];
  for (const [name, s] of state) {
    if (s.last === latest && s.run >= 2) current.push({ name, streak: s.run, since: s.start });
    if (s.longest >= 3) allTime.push({ name, longestStreak: s.longest, from: s.from, to: s.to });
  }
  return {
    current: current.sort((a, b) => b.streak - a.streak).slice(0, STREAK_LIMIT),
    allTime: allTime.sort((a, b) => b.longestStreak - a.longestStreak).slice(0, STREAK_LIMIT),
  };
}
