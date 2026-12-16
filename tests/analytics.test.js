import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAnalytics, computeStreaks, indexFromKeys, isConsecutive } from "../scripts/analytics-core.js";

const repo = (name, extra = {}) => ({ name, rank: 1, stars: 100, todayStars: 10, language: "Rust", languageColor: "#dea584", ...extra });

describe("indexFromKeys", () => {
  it("collects dates newest-first and per-language slugs", () => {
    const { dates, languages } = indexFromKeys([
      "snapshots/2026-01-02/daily-all.json",
      "snapshots/2026-01-01/daily-rust.json",
      "snapshots/2026-01-01/weekly-go.json",
      "snapshots/2026-01-03/daily-c++.json",
      "analytics/summary.json",
    ]);
    assert.deepEqual(dates, ["2026-01-03", "2026-01-02", "2026-01-01"]);
    assert.deepEqual(languages, ["c++", "rust"]);
  });
});

describe("isConsecutive", () => {
  it("handles month/year boundaries and DST-free UTC math", () => {
    assert.ok(isConsecutive("2025-12-31", "2026-01-01"));
    assert.ok(isConsecutive("2026-03-08", "2026-03-09"));
    assert.ok(!isConsecutive("2026-01-01", "2026-01-01"));
    assert.ok(!isConsecutive("2026-01-02", "2026-01-01"));
  });
});

describe("buildAnalytics", () => {
  const byDate = new Map([
    ["2026-01-01", [repo("a/a", { stars: 100, rank: 3 }), repo("b/b", { language: "Go" })]],
    ["2026-01-02", [repo("a/a", { stars: 150, todayStars: 50, rank: 1 })]],
    ["2026-01-03", [repo("a/a", { stars: 180, description: "newest desc" }), repo("c/c")]],
  ]);
  const out = buildAnalytics(byDate, { allDates: ["2026-01-03", "2026-01-02", "2026-01-01"], languages: ["go", "rust"], now: new Date("2026-01-03T12:00:00Z") });
  const a = out.frequency.repos.find((r) => r.name === "a/a");

  it("tracks first/last seen, star growth, peak gain and best rank", () => {
    assert.equal(a.count, 3);
    assert.equal(a.firstSeen, "2026-01-01");
    assert.equal(a.lastSeen, "2026-01-03");
    assert.equal(a.firstStars, 100);
    assert.equal(a.latestStars, 180);
    assert.equal(a.maxStars, 50);
    assert.equal(a.bestRank, 1);
    assert.equal(a.description, "newest desc");
    assert.deepEqual(a.dates, ["2026-01-03", "2026-01-02", "2026-01-01"]);
  });

  it("ranks frequency by days on trending", () => {
    assert.equal(out.frequency.repos[0].name, "a/a");
  });

  it("computes language trends and summary", () => {
    assert.deepEqual(out.languageTrends.trends.Rust.map((p) => p.count), [1, 1, 2]);
    assert.equal(out.languageTrends.colors.Rust, "#dea584");
    assert.equal(out.summary.totalReposTracked, 3);
    assert.equal(out.summary.daysArchived, 3);
    assert.equal(out.summary.oldestSnapshot, "2026-01-01");
    assert.deepEqual(out.index.availableDates, ["2026-01-03", "2026-01-02", "2026-01-01"]);
  });

  it("finds live streaks", () => {
    assert.deepEqual(out.streaks.current, [{ name: "a/a", streak: 3, since: "2026-01-01" }]);
    assert.deepEqual(out.streaks.allTime, [{ name: "a/a", longestStreak: 3, from: "2026-01-01", to: "2026-01-03" }]);
  });
});

describe("computeStreaks", () => {
  it("breaks streaks on missing days", () => {
    const m = new Map([
      ["2026-01-01", [{ name: "x/x" }]],
      ["2026-01-02", [{ name: "x/x" }]],
      ["2026-01-04", [{ name: "x/x" }]],
    ]);
    const s = computeStreaks(m, ["2026-01-01", "2026-01-02", "2026-01-04"]);
    assert.deepEqual(s.current, []);
    assert.deepEqual(s.allTime, []);
  });
});
