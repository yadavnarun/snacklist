import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet as trending } from "../functions/api/trending.js";
import { onRequestGet as search } from "../functions/api/search.js";
import { onRequestGet as analytics } from "../functions/api/analytics.js";
import { onRequestGet as meta } from "../functions/api/meta.js";
import { onRequestGet as archive } from "../functions/api/archive.js";
import { onRequestGet as feed } from "../functions/api/feed.js";
import { onRequestGet as repo } from "../functions/api/repo.js";
import { onRequestGet as health } from "../functions/api/health.js";

function makeRequest(url) {
  return { url };
}

function makeEnv(store = {}) {
  return {
    ARCHIVE_BUCKET: {
      async get(key) {
        if (key in store) {
          const data = store[key];
          return {
            body: JSON.stringify(data),
            json: async () => data,
          };
        }
        return null;
      },
      async list({ prefix }) {
        const keys = Object.keys(store)
          .filter((k) => k.startsWith(prefix || ""))
          .map((key) => ({ key }));
        return { objects: keys, truncated: false };
      },
    },
  };
}

describe("trending API", () => {
  it("returns 400 for invalid period", async () => {
    const res = await trending({
      request: makeRequest("https://x.com/api/trending?period=monthly"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error.includes("Invalid period"));
  });

  it("returns 400 for invalid date format", async () => {
    const res = await trending({
      request: makeRequest("https://x.com/api/trending?date=not-a-date"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error.includes("Invalid date"));
  });

  it("returns 404 when snapshot not found", async () => {
    const res = await trending({
      request: makeRequest("https://x.com/api/trending?period=daily&date=2026-01-01&lang=all"),
      env: makeEnv(),
    });
    assert.equal(res.status, 404);
  });

  it("returns snapshot data when found", async () => {
    const snapshot = { repos: [{ name: "test/repo" }] };
    const res = await trending({
      request: makeRequest("https://x.com/api/trending?period=daily&date=2026-04-27&lang=all"),
      env: makeEnv({ "snapshots/2026-04-27/daily-all.json": snapshot }),
    });
    assert.equal(res.status, 200);
  });

  it("sanitizes language parameter", async () => {
    const snapshot = { repos: [] };
    const res = await trending({
      request: makeRequest("https://x.com/api/trending?period=daily&date=2026-04-27&lang=C%23"),
      env: makeEnv({ "snapshots/2026-04-27/daily-c#.json": snapshot }),
    });
    assert.equal(res.status, 200);
  });

  it("accepts daily and weekly periods", async () => {
    const env = makeEnv({
      "snapshots/2026-04-27/daily-all.json": { repos: [] },
      "snapshots/2026-04-27/weekly-all.json": { repos: [] },
    });
    const daily = await trending({
      request: makeRequest("https://x.com/api/trending?period=daily&date=2026-04-27"),
      env,
    });
    const weekly = await trending({
      request: makeRequest("https://x.com/api/trending?period=weekly&date=2026-04-27"),
      env,
    });
    assert.equal(daily.status, 200);
    assert.equal(weekly.status, 200);
  });
});

describe("search API", () => {
  it("returns 400 for empty query", async () => {
    const res = await search({
      request: makeRequest("https://x.com/api/search?q="),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns 400 for single char query", async () => {
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=a"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns empty results when no frequency data", async () => {
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=test"),
      env: makeEnv(),
    });
    const body = await res.json();
    assert.deepEqual(body.results, []);
  });

  it("finds repos by name", async () => {
    const freq = {
      repos: [
        { name: "facebook/react", description: "UI library", language: "JavaScript" },
        { name: "vuejs/vue", description: "Progressive framework", language: "JavaScript" },
      ],
    };
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=react"),
      env: makeEnv({ "analytics/frequency.json": freq }),
    });
    const body = await res.json();
    assert.equal(body.results.length, 1);
    assert.equal(body.results[0].name, "facebook/react");
  });

  it("finds repos by description", async () => {
    const freq = {
      repos: [
        { name: "owner/repo", description: "A blazing fast bundler", language: "Rust" },
      ],
    };
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=bundler"),
      env: makeEnv({ "analytics/frequency.json": freq }),
    });
    const body = await res.json();
    assert.equal(body.results.length, 1);
  });

  it("finds repos by language", async () => {
    const freq = {
      repos: [
        { name: "owner/repo", description: "Test", language: "Rust" },
        { name: "owner/other", description: "Test", language: "Go" },
      ],
    };
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=rust"),
      env: makeEnv({ "analytics/frequency.json": freq }),
    });
    const body = await res.json();
    assert.equal(body.results.length, 1);
  });

  it("caps results at 50", async () => {
    const repos = Array.from({ length: 100 }, (_, i) => ({
      name: `owner/test-${i}`,
      description: "test repo",
      language: "JS",
    }));
    const res = await search({
      request: makeRequest("https://x.com/api/search?q=test"),
      env: makeEnv({ "analytics/frequency.json": { repos } }),
    });
    const body = await res.json();
    assert.equal(body.results.length, 50);
    assert.equal(body.total, 100);
  });
});

describe("analytics API", () => {
  it("defaults to summary type when no type param", async () => {
    const data = { totalReposTracked: 100 };
    const res = await analytics({
      request: makeRequest("https://x.com/api/analytics"),
      env: makeEnv({ "analytics/summary.json": data }),
    });
    assert.equal(res.status, 200);
  });

  it("returns 400 for invalid type", async () => {
    const res = await analytics({
      request: makeRequest("https://x.com/api/analytics?type=bogus"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns data for valid type", async () => {
    const data = { computedAt: "2026-04-27", repos: [] };
    const res = await analytics({
      request: makeRequest("https://x.com/api/analytics?type=frequency"),
      env: makeEnv({ "analytics/frequency.json": data }),
    });
    assert.equal(res.status, 200);
  });

  it("returns 404 when analytics not computed yet", async () => {
    const res = await analytics({
      request: makeRequest("https://x.com/api/analytics?type=frequency"),
      env: makeEnv(),
    });
    assert.equal(res.status, 404);
  });
});

describe("meta API", () => {
  it("returns empty defaults when no index exists", async () => {
    const res = await meta({
      request: makeRequest("https://x.com/api/meta"),
      env: makeEnv(),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.availableDates, []);
    assert.deepEqual(body.languages, []);
    assert.equal(body.lastUpdated, null);
  });

  it("returns index data when available", async () => {
    const index = { availableDates: ["2026-04-27"], languages: ["javascript"] };
    const res = await meta({
      request: makeRequest("https://x.com/api/meta"),
      env: makeEnv({ "index.json": index }),
    });
    assert.equal(res.status, 200);
  });
});

describe("archive API", () => {
  it("returns 400 when from/to missing", async () => {
    const res = await archive({
      request: makeRequest("https://x.com/api/archive"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error.includes("Missing"));
  });

  it("returns 400 for invalid date format", async () => {
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=bad&to=bad"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error.includes("Invalid date"));
  });

  it("returns 400 for invalid period", async () => {
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=2026-04-01&to=2026-04-03&period=monthly"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns 400 for range exceeding 90 days", async () => {
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=2026-01-01&to=2026-06-01"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.error.includes("too large"));
  });

  it("returns snapshots for valid range", async () => {
    const snap1 = { date: "2026-04-25", repos: [{ name: "a/b" }] };
    const snap2 = { date: "2026-04-26", repos: [{ name: "c/d" }] };
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=2026-04-25&to=2026-04-26"),
      env: makeEnv({
        "snapshots/2026-04-25/daily-all.json": snap1,
        "snapshots/2026-04-26/daily-all.json": snap2,
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 2);
    assert.equal(body.snapshots.length, 2);
  });

  it("returns empty when no snapshots exist in range", async () => {
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=2026-04-25&to=2026-04-26"),
      env: makeEnv(),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 0);
    assert.deepEqual(body.snapshots, []);
  });

  it("sanitizes language parameter", async () => {
    const snap = { repos: [] };
    const res = await archive({
      request: makeRequest("https://x.com/api/archive?from=2026-04-25&to=2026-04-25&lang=C%23"),
      env: makeEnv({ "snapshots/2026-04-25/daily-c#.json": snap }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 1);
  });
});

describe("feed API", () => {
  it("returns valid RSS XML when no data exists", async () => {
    const res = await feed({ request: makeRequest("https://snack.test/api/feed"), env: makeEnv() });
    assert.equal(res.headers.get("Content-Type"), "application/rss+xml; charset=utf-8");
    const body = await res.text();
    assert.ok(body.includes("<rss version"));
    assert.ok(body.includes("<channel>"));
  });

  it("returns top 25 repos as RSS items", async () => {
    const repos = Array.from({ length: 30 }, (_, i) => ({
      rank: i + 1,
      name: `user/repo-${i}`,
      description: `Desc ${i}`,
      language: "JavaScript",
      stars: 100 + i,
      todayStars: 10 + i,
    }));
    const env = makeEnv({
      "index.json": { availableDates: ["2026-04-27"] },
      "snapshots/2026-04-27/daily-all.json": { repos },
    });
    const res = await feed({ request: makeRequest("https://snack.test/api/feed"), env });
    const body = await res.text();
    const itemCount = (body.match(/<item>/g) || []).length;
    assert.equal(itemCount, 25);
    assert.ok(body.includes("user/repo-0"));
    assert.ok(!body.includes("user/repo-29"));
  });

  it("escapes XML special characters", async () => {
    const env = makeEnv({
      "index.json": { availableDates: ["2026-04-27"] },
      "snapshots/2026-04-27/daily-all.json": {
        repos: [{ rank: 1, name: "user/test&repo", description: '<script>"hello"</script>', stars: 10 }],
      },
    });
    const res = await feed({ request: makeRequest("https://snack.test/api/feed"), env });
    const body = await res.text();
    assert.ok(body.includes("&amp;"));
    assert.ok(body.includes("&lt;script&gt;"));
    assert.ok(!body.includes("<script>"));
  });
});

describe("repo API", () => {
  it("returns 400 for missing name", async () => {
    const res = await repo({
      request: makeRequest("https://x.com/api/repo"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns 400 for name without slash", async () => {
    const res = await repo({
      request: makeRequest("https://x.com/api/repo?name=just-a-name"),
      env: makeEnv(),
    });
    assert.equal(res.status, 400);
  });

  it("returns 404 when no analytics data exists", async () => {
    const res = await repo({
      request: makeRequest("https://x.com/api/repo?name=user/repo"),
      env: makeEnv(),
    });
    assert.equal(res.status, 404);
  });

  it("returns 404 when repo not found in frequency", async () => {
    const res = await repo({
      request: makeRequest("https://x.com/api/repo?name=user/missing"),
      env: makeEnv({ "analytics/frequency.json": { repos: [{ name: "user/other", count: 5 }] } }),
    });
    assert.equal(res.status, 404);
  });

  it("returns repo data when found", async () => {
    const repoData = { name: "user/repo", count: 10, firstSeen: "2026-04-20", lastSeen: "2026-04-27" };
    const res = await repo({
      request: makeRequest("https://x.com/api/repo?name=user/repo"),
      env: makeEnv({ "analytics/frequency.json": { repos: [repoData] } }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.repo.name, "user/repo");
    assert.equal(body.repo.count, 10);
  });
});

describe("health API", () => {
  it("returns default when no health data exists", async () => {
    const res = await health({ env: makeEnv() });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "unknown");
    assert.equal(body.lastScrape, null);
  });

  it("returns health data when available", async () => {
    const data = {
      lastScrape: "2026-04-27T00:00:00Z",
      durationSeconds: 12.5,
      successSnapshots: 10,
      failedSnapshots: 1,
      languages: ["JavaScript", "Python"],
      status: "ok",
    };
    const res = await health({ env: makeEnv({ "health.json": data }) });
    assert.equal(res.status, 200);
  });
});
