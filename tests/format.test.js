import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatNum, timeAgo, sanitizeColor, langLabel, addDays, daysBetween, relativeDay, sortRepos, filterRepos,
  languageBreakdown, summarize, toCSV, calendarWeeks,
} from "../public/js/lib/format.js";
import { parseHash } from "../public/js/router.js";

describe("formatNum", () => {
  it("abbreviates", () => {
    assert.equal(formatNum(999), "999");
    assert.equal(formatNum(1000), "1k");
    assert.equal(formatNum(1250), "1.3k");
    assert.equal(formatNum(12_500), "13k");
    assert.equal(formatNum(2_400_000), "2.4M");
    assert.equal(formatNum(undefined), "0");
  });
});

describe("dates", () => {
  const now = new Date("2026-12-16T10:00:00Z");
  it("adds days across month and year ends", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.equal(daysBetween("2026-01-01", "2026-12-31"), 364);
  });
  it("labels relative days", () => {
    assert.equal(relativeDay("2026-12-16", now), "Today");
    assert.equal(relativeDay("2026-12-15", now), "Yesterday");
    assert.equal(relativeDay("2026-11-01", now), "Nov 1, 2026");
  });
  it("timeAgo", () => {
    assert.equal(timeAgo(null), "never");
    assert.equal(timeAgo("2026-12-16T09:59:30Z", now.getTime()), "just now");
    assert.equal(timeAgo("2026-12-16T07:00:00Z", now.getTime()), "3h ago");
  });
  it("calendar weeks start on Sunday and pad", () => {
    const weeks = calendarWeeks("2026-12-16", 10); // Dec 7 (Mon) .. Dec 16 (Wed)
    assert.equal(weeks[0][0], null);
    assert.equal(weeks[0][1], "2026-12-07");
    assert.ok(weeks.every((w) => w.length === 7));
    assert.equal(weeks.flat().filter(Boolean).length, 10);
  });
});

describe("safety", () => {
  it("only allows hex colors", () => {
    assert.equal(sanitizeColor("#3572A5"), "#3572A5");
    assert.equal(sanitizeColor("red;background:url(x)"), null);
    assert.equal(sanitizeColor(null), null);
  });
  it("neutralises spreadsheet formulas in CSV", () => {
    const csv = toCSV([{ rank: 1, name: "a/b", description: '=HYPERLINK("x")', stars: 1 }]);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  });
});

describe("lists", () => {
  const repos = [
    { rank: 1, name: "a/zed", description: "fast editor", language: "Rust", languageColor: "#dea584", stars: 5, todayStars: 10 },
    { rank: 2, name: "b/web", description: "UI kit", language: "TypeScript", stars: 50, todayStars: 30 },
    { rank: 3, name: "c/cli", description: "rust cli", language: "Rust", stars: 1, todayStars: 5 },
  ];
  it("sorts", () => {
    assert.deepEqual(sortRepos(repos, "gained").map((r) => r.rank), [2, 1, 3]);
    assert.deepEqual(sortRepos(repos, "bogus").map((r) => r.rank), [1, 2, 3]);
  });
  it("filters on all terms", () => {
    assert.deepEqual(filterRepos(repos, "rust").map((r) => r.rank), [1, 3]);
    assert.deepEqual(filterRepos(repos, "rust cli").map((r) => r.rank), [3]);
    assert.equal(filterRepos(repos, "  ").length, 3);
  });
  it("summarizes languages", () => {
    const b = languageBreakdown(repos);
    assert.equal(b[0].language, "Rust");
    assert.equal(b[0].count, 2);
    const s = summarize(repos);
    assert.equal(s.gained, 45);
    assert.equal(s.top.name, "b/web");
  });
  it("labels language slugs", () => {
    assert.equal(langLabel("c++"), "C++");
    assert.equal(langLabel("jupyter-notebook"), "Jupyter Notebook");
    assert.equal(langLabel("zig"), "Zig");
  });
});

describe("router", () => {
  it("parses routes and legacy aliases", () => {
    assert.equal(parseHash("").page, "today");
    assert.equal(parseHash("#/analytics").page, "insights");
    assert.equal(parseHash("#/bookmarks").page, "saved");
    assert.deepEqual(parseHash("#/archive/2026-12-01?period=weekly").rest, ["2026-12-01"]);
    assert.equal(parseHash("#/archive/2026-12-01?period=weekly").params.get("period"), "weekly");
    assert.deepEqual(parseHash("#/repo?name=a/b").rest, ["a", "b"]);
    assert.deepEqual(parseHash("#/repo/a/b").rest, ["a", "b"]);
  });
});
