// Pure weekly-recap math, shared by the recap page (browser) and the recap RSS feed
// (Pages Function imports this file directly). No DOM, no fetch.

import { languageBreakdown, weekRange, isoWeek, addDays } from "./format.js";

/**
 * Folds one week's daily snapshots into per-repo totals.
 * @param {{date: string, repos: object[]}[]} snapshots
 * @param {{ isNew?: (name: string) => boolean }} [opts]  isNew: first-ever appearance is this week
 */
export function summarizeWeek(snapshots, { isNew } = {}) {
  const repos = new Map();
  const days = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of days) {
    const seen = new Set(); // a repo counts once per day even if a snapshot lists it twice
    for (const r of s.repos || []) {
      if (seen.has(r.name)) continue;
      seen.add(r.name);
      const e = repos.get(r.name) || { ...r, days: 0, gained: 0, peak: 0, bestRank: r.rank };
      e.days++;
      e.gained += r.todayStars || 0;
      e.peak = Math.max(e.peak, r.todayStars || 0);
      e.bestRank = Math.min(e.bestRank ?? Infinity, r.rank ?? Infinity);
      e.last = s.date;
      e.description = r.description || e.description;
      e.stars = r.stars ?? e.stars;
      e.language = r.language || e.language;
      e.languageColor = r.languageColor || e.languageColor;
      repos.set(r.name, e);
    }
  }
  const all = [...repos.values()];
  const byGain = [...all].sort((a, b) => b.gained - a.gained);
  return {
    dates: days.map((s) => s.date),
    all,
    gained: all.reduce((s, r) => s + r.gained, 0),
    top: byGain[0] || null,
    newcomers: isNew ? byGain.filter((r) => isNew(r.name)) : [],
    sticky: [...all].sort((a, b) => b.days - a.days || b.gained - a.gained),
    peaks: [...all].sort((a, b) => b.peak - a.peak),
    languages: languageBreakdown(all),
  };
}

/**
 * What changed since the previous week: repos that dropped off, and language share shifts.
 * @param {ReturnType<typeof summarizeWeek>} cur
 * @param {ReturnType<typeof summarizeWeek>} prev
 */
export function compareWeeks(cur, prev) {
  const now = new Set(cur.all.map((r) => r.name));
  const dropped = prev.all.filter((r) => !now.has(r.name)).sort((a, b) => b.days - a.days || b.gained - a.gained);
  const was = new Set(prev.all.map((r) => r.name));
  const returning = cur.all.filter((r) => was.has(r.name)).length;

  // Compare shares, not counts: weeks can have different numbers of archived days.
  const share = (week) => new Map(week.languages.map((l) => [l.language, l.share]));
  const a = share(cur);
  const b = share(prev);
  const shifts = [...new Set([...a.keys(), ...b.keys()])]
    .filter((l) => l !== "Other")
    .map((language) => ({ language, now: a.get(language) || 0, before: b.get(language) || 0 }))
    .map((s) => ({ ...s, delta: s.now - s.before }))
    .filter((s) => Math.abs(s.delta) >= 0.01)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  return { dropped, returning, shifts };
}

/** The ISO week before `week` ("2026-W01" -> "2025-W52"/"W53"). */
export function previousWeek(week) {
  const [mon] = weekRange(week);
  return isoWeek(addDays(mon, -1));
}
