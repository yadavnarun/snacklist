import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarizeWeek, compareWeeks, previousWeek } from "../public/js/lib/recap.js";
import { completedWeeks, onRequestGet as recapFeed } from "../functions/api/recap-feed.js";

const r = (name, rank, todayStars, language = "Rust") => ({ name, rank, todayStars, language, stars: 100 });

const week = [
  { date: "2026-12-08", repos: [r("a/a", 1, 100), r("b/b", 2, 50, "Go")] },
  { date: "2026-12-07", repos: [r("a/a", 3, 30), r("c/c", 1, 500, "Go")] },
];

describe("summarizeWeek", () => {
  const w = summarizeWeek(week, { isNew: (n) => n === "c/c" });

  it("totals days, gains, peaks and best rank per repo", () => {
    const a = w.all.find((x) => x.name === "a/a");
    assert.deepEqual([a.days, a.gained, a.peak, a.bestRank, a.last], [2, 130, 100, 1, "2026-12-08"]);
    assert.equal(w.gained, 680);
    assert.deepEqual(w.dates, ["2026-12-07", "2026-12-08"]);
  });

  it("counts a repo once per day even if a snapshot repeats it", () => {
    const dup = summarizeWeek([{ date: "2026-12-07", repos: [r("a/a", 1, 10), r("a/a", 5, 10)] }]);
    assert.equal(dup.all[0].days, 1);
    assert.equal(dup.all[0].gained, 10);
  });

  it("ranks top, sticky, peaks and newcomers", () => {
    assert.equal(w.top.name, "c/c");
    assert.equal(w.sticky[0].name, "a/a");
    assert.equal(w.peaks[0].name, "c/c");
    assert.deepEqual(w.newcomers.map((x) => x.name), ["c/c"]);
    assert.deepEqual(summarizeWeek(week).newcomers, []);
  });
});

describe("compareWeeks", () => {
  it("finds dropped repos and language share shifts", () => {
    const cur = summarizeWeek([{ date: "2026-12-14", repos: [r("a/a", 1, 1), r("d/d", 2, 1)] }]);
    const prev = summarizeWeek(week);
    const diff = compareWeeks(cur, prev);
    assert.deepEqual(diff.dropped.map((x) => x.name).sort(), ["b/b", "c/c"]);
    assert.equal(diff.returning, 1);
    const rust = diff.shifts.find((s) => s.language === "Rust");
    assert.ok(Math.abs(rust.delta - (1 - 1 / 3)) < 1e-9);
    assert.equal(diff.shifts[0].language, "Rust"); // largest absolute change first
  });
});

describe("weeks", () => {
  it("steps back across year boundaries", () => {
    assert.equal(previousWeek("2026-W51"), "2026-W50");
    assert.equal(previousWeek("2027-W01"), "2026-W53");
  });

  it("keeps only finished weeks, newest first, plus one for comparison", () => {
    // 2026-12-16 is a Wednesday: W51 is in progress.
    const dates = [];
    for (let i = 0; i < 40; i++) dates.push(new Date(Date.UTC(2026, 11, 16 - i)).toISOString().slice(0, 10));
    const weeks = completedWeeks(dates, 3);
    assert.deepEqual(weeks.map((w) => w.week), ["2026-W50", "2026-W49", "2026-W48", "2026-W47"]);
    assert.equal(weeks[0].dates.length, 7);
    assert.equal(weeks[0].dates[0], "2026-12-07");
  });
});

describe("recap feed", () => {
  it("renders one escaped item per completed week", async () => {
    const store = { "index.json": { availableDates: ["2026-12-14", "2026-12-08", "2026-12-07", "2026-12-01"] } };
    for (const s of week) store[`snapshots/${s.date}/daily-all.json`] = { repos: s.repos };
    store["snapshots/2026-12-14/daily-all.json"] = { repos: [r("a/a", 1, 5)] };
    store["snapshots/2026-12-01/daily-all.json"] = { repos: [r("<x>/y", 1, 5)] };
    const env = { ARCHIVE_BUCKET: { get: async (k) => (k in store ? { json: async () => store[k] } : null) } };
    const res = await recapFeed({ request: { url: "https://s.example/api/recap-feed" }, env });
    const xml = await res.text();
    assert.equal(res.headers.get("Content-Type"), "application/rss+xml; charset=utf-8");
    assert.equal((xml.match(/<item>/g) || []).length, 2); // W50 and W49; W51 still running
    assert.ok(xml.includes("<link>https://s.example/recap/2026-W50</link>"));
    assert.ok(xml.includes("c/c led with +500"));
    assert.ok(!xml.includes("<x>"));
    assert.ok(xml.includes("Dropped off")); // W50 compared with W49
  });
});
