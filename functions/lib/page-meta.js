// Pure builders for per-page <head> metadata (unit-tested). Rendering lives in page.js.

const SITE = "Snacklist";

const fmtDay = (d) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtNum = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n || 0));
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s || "");

export const DEFAULT_META = {
  title: `${SITE} · GitHub Trending, archived`,
  description: "Every GitHub Trending list, archived daily. Browse past days, spot repos on a streak, and save the ones worth a look.",
};

export function repoMeta(name, repo) {
  if (!repo) {
    return {
      title: `${name} · ${SITE}`,
      description: `${name} hasn't appeared on GitHub Trending yet.`,
      noindex: true,
    };
  }
  const days = `${repo.count} ${repo.count === 1 ? "day" : "days"}`;
  const bits = [
    `On GitHub Trending for ${days}`,
    repo.bestRank ? `best rank #${repo.bestRank}` : null,
    repo.maxStars ? `peak +${fmtNum(repo.maxStars)} stars in a day` : null,
    `first seen ${fmtDay(repo.firstSeen)}`,
  ].filter(Boolean);
  return {
    title: `${name}: trending ${days} · ${SITE}`,
    description: clip(`${bits.join(", ")}. ${repo.description || ""}`.trim(), 200),
  };
}

export function dayMeta(date, stats) {
  const title = `GitHub Trending on ${fmtDay(date)} · ${SITE}`;
  if (!stats) return { title, description: `The GitHub Trending list as it was on ${fmtDay(date)}.` };
  const top = stats.top ? ` Top riser: ${stats.top.name} (+${fmtNum(stats.top.gain)}).` : "";
  return {
    title,
    description: `${stats.count} repos gained ${fmtNum(stats.gained)} stars on ${fmtDay(date)}.${stats.lead ? ` ${stats.lead} led the list.` : ""}${top}`,
  };
}

export function recapMeta(week) {
  return {
    title: `GitHub Trending recap${week ? `, ${week}` : ""} · ${SITE}`,
    description: "The week on GitHub Trending: newcomers, the repos that wouldn't leave, the biggest single-day gains and the language mix.",
  };
}

/**
 * @param {string|null} name  display name ("Jupyter Notebook"), null if unknown
 * @param {{ repos: number, leader?: string|null, leaderDays?: number }} [stats]
 */
export function langMeta(name, stats) {
  if (!name) return { title: `Languages on GitHub Trending · ${SITE}`, description: "Every language that has made GitHub Trending, with all-time leaderboards and share of the list." };
  const leader = stats?.leader ? ` ${stats.leader} leads with ${stats.leaderDays} ${stats.leaderDays === 1 ? "day" : "days"} on the list.` : "";
  return {
    title: `${name} on GitHub Trending · ${SITE}`,
    description: clip(`${stats?.repos ? `${stats.repos} ${name} repos have made GitHub Trending.` : `${name} on GitHub Trending.`}${leader} All-time leaderboard, share of the daily list, and today's ${name} repos.`, 200),
  };
}

export const STATIC_META = {
  insights: { title: `Insights: what keeps trending · ${SITE}`, description: "Hall of fame, live streaks, breakouts and language share across GitHub Trending." },
  saved: { title: `Saved · ${SITE}`, description: DEFAULT_META.description, noindex: true },
};
