import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatNum, timeAgo, sanitizeColor, langLabel, addDays, daysBetween, relativeDay, sortRepos, filterRepos,
  languageBreakdown, summarize, toCSV, calendarWeeks,
} from "../public/js/lib/format.js";
import { parsePath, legacyHashToPath, isAppPath } from "../public/js/router.js";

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
  it("parses paths", () => {
    assert.equal(parsePath("/", "").page, "today");
    assert.equal(parsePath("/analytics", "").page, "insights");
    assert.equal(parsePath("/bookmarks", "").page, "saved");
    assert.deepEqual(parsePath("/archive/2026-12-01", "?period=weekly").rest, ["2026-12-01"]);
    assert.equal(parsePath("/archive/2026-12-01", "?period=weekly").params.get("period"), "weekly");
    assert.deepEqual(parsePath("/repo/a/b", "").rest, ["a", "b"]);
    assert.deepEqual(parsePath("/recap/2026-W50", "").rest, ["2026-W50"]);
  });
  it("rewrites legacy hash URLs to paths", () => {
    assert.equal(legacyHashToPath("#/"), "/");
    assert.equal(legacyHashToPath("#/?period=weekly&lang=rust"), "/?period=weekly&lang=rust");
    assert.equal(legacyHashToPath("#/analytics"), "/insights");
    assert.equal(legacyHashToPath("#/bookmarks"), "/saved");
    assert.equal(legacyHashToPath("#/repo?name=a/b"), "/repo/a/b");
    assert.equal(legacyHashToPath("#/archive/2026-12-01?period=weekly"), "/archive/2026-12-01?period=weekly");
    assert.equal(legacyHashToPath("#section"), null);
    assert.equal(legacyHashToPath(""), null);
  });
  it("only claims app paths", () => {
    for (const p of ["/", "/archive/2026-01-01", "/repo/a/b", "/recap", "/insights", "/saved", "/analytics"]) assert.ok(isAppPath(p), p);
    for (const p of ["/api/feed", "/api/auth/login", "/badge/a/b.svg", "/sitemap.xml", "/css/app.css"]) assert.ok(!isAppPath(p), p);
  });
});

describe("weeks", async () => {
  const { isoWeek, weekRange, levels } = await import("../public/js/lib/format.js");
  it("computes ISO week ids including year edges", () => {
    assert.equal(isoWeek("2026-12-16"), "2026-W51");
    assert.equal(isoWeek("2026-12-14"), "2026-W51");
    assert.equal(isoWeek("2026-12-13"), "2026-W50");
    assert.equal(isoWeek("2027-01-01"), "2026-W53");
    assert.equal(isoWeek("2025-12-29"), "2026-W01");
    assert.equal(isoWeek("2021-01-03"), "2020-W53");
  });
  it("round-trips week ranges", () => {
    assert.deepEqual(weekRange("2026-W51"), ["2026-12-14", "2026-12-20"]);
    assert.deepEqual(weekRange("2026-W01"), ["2025-12-29", "2026-01-04"]);
    for (const d of ["2026-03-04", "2026-06-30", "2027-01-01", "2020-12-31"]) {
      const [a, b] = weekRange(isoWeek(d));
      assert.ok(a <= d && d <= b, d);
    }
    assert.equal(weekRange("nope"), null);
  });
  it("buckets activity into 4 levels", () => {
    const lv = levels([10, 20, 30, 40, 50, 60, 70, 80]);
    assert.equal(lv(0), 0);
    assert.equal(lv(10), 1);
    assert.equal(lv(80), 4);
  });
});

describe("language slugs", async () => {
  const { langSlug, langPath, langHref, langFromPath } = await import("../public/js/lib/format.js");
  const { sanitizeLang } = await import("../functions/lib/http.js");
  const langs = ["c#", "c++", "jupyter notebook", "objective-c", "visual basic .net"];

  it("matches the archive's key format (lowercase, spaces kept)", () => {
    assert.equal(langSlug("Jupyter Notebook"), "jupyter notebook");
    assert.equal(sanitizeLang("Jupyter Notebook"), "jupyter notebook");
    assert.equal(sanitizeLang("visual basic .net"), "visual basic .net");
    assert.equal(sanitizeLang("c#"), "c#");
    assert.equal(sanitizeLang("../etc/passwd"), "..etcpasswd");
    assert.equal(sanitizeLang(""), "all");
  });

  it("round-trips pretty /lang/ paths", () => {
    assert.equal(langPath("Jupyter Notebook"), "jupyter-notebook");
    assert.equal(langFromPath("jupyter-notebook", langs), "jupyter notebook");
    assert.equal(langFromPath("objective-c", langs), "objective-c");
    assert.equal(langFromPath(encodeURIComponent("c#"), langs), "c#");
    assert.equal(langFromPath("visual-basic-.net", langs), "visual basic .net");
    assert.equal(langFromPath("cobol", langs), null);
  });

  it("encodes hrefs so # and % survive navigation", () => {
    assert.equal(langHref("c#"), "/lang/c%23"); // raw "#" would start a fragment -> /lang/c
    assert.equal(langHref("Jupyter Notebook"), "/lang/jupyter-notebook");
  });

  it("never throws on malformed or pre-decoded segments", () => {
    assert.equal(langFromPath("%E0%A4", langs), null);
    assert.equal(langFromPath("100%", langs), null);
    assert.equal(langFromPath("c#", langs), "c#"); // router already decoded it
  });
});
