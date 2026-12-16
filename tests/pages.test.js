import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { badgeMessage, renderBadge } from "../functions/lib/badge.js";
import { repoMeta, dayMeta, recapMeta, DEFAULT_META } from "../functions/lib/page-meta.js";
import { onRequestGet as badge } from "../functions/badge/[[path]].js";
import { onRequestGet as sitemap } from "../functions/sitemap.xml.js";
import { onRequestGet as robots } from "../functions/robots.txt.js";
import { onRequestGet as repoApi } from "../functions/api/repo.js";
import { buildFeed } from "../functions/api/feed.js";

function makeEnv(store = {}, extra = {}) {
  return {
    ...extra,
    ARCHIVE_BUCKET: {
      async get(key) {
        return key in store ? { json: async () => store[key] } : null;
      },
    },
  };
}

const HISTORY = {
  name: "acme/rocket",
  count: 12,
  firstSeen: "2026-05-01",
  lastSeen: "2026-12-10",
  bestRank: 1,
  maxStars: 4200,
  description: "Fast <things>",
  dates: ["2026-12-10"],
};

describe("badge", () => {
  it("describes days on trending and a top-10 peak", () => {
    assert.equal(badgeMessage(HISTORY).text, "trended 12 days · peak #1");
    assert.equal(badgeMessage({ ...HISTORY, count: 1, bestRank: 14 }).text, "trended 1 day");
    assert.equal(badgeMessage(null).text, "not trending yet");
  });

  it("escapes text and produces a well-formed svg", () => {
    const svg = renderBadge("snack<list>", { text: "a&b", color: "#000" });
    assert.match(svg, /^<svg /);
    assert.ok(svg.includes("snack&lt;list&gt;"));
    assert.ok(svg.includes("a&amp;b"));
    assert.ok(!svg.includes("<list>"));
  });

  it("serves history from the all-time shard, case-insensitively", async () => {
    const env = makeEnv({ "analytics/history/a.json": { repos: { "acme/rocket": HISTORY } } });
    const res = await badge({ params: { path: ["Acme", "Rocket.svg"] }, env });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "image/svg+xml; charset=utf-8");
    assert.ok((await res.text()).includes("trended 12 days"));
  });

  it("falls back to the 90-day frequency file", async () => {
    const env = makeEnv({ "analytics/frequency.json": { repos: [{ ...HISTORY, count: 3, bestRank: 20 }] } });
    const res = await badge({ params: { path: ["acme", "rocket.svg"] }, env });
    assert.ok((await res.text()).includes("trended 3 days"));
  });

  it("rejects invalid names with a 400 badge", async () => {
    const res = await badge({ params: { path: ["../etc", "x", "y.svg"] }, env: makeEnv() });
    assert.equal(res.status, 400);
    assert.ok((await res.text()).includes("invalid repo"));
  });
});

describe("repo api scope", () => {
  it("marks shard data all-time and frequency data 90d", async () => {
    const shardEnv = makeEnv({ "analytics/history/a.json": { repos: { "acme/rocket": HISTORY } } });
    const a = await (await repoApi({ request: { url: "https://x/api/repo?name=acme/rocket" }, env: shardEnv })).json();
    assert.equal(a.repo.scope, "all-time");
    const freqEnv = makeEnv({ "analytics/frequency.json": { repos: [HISTORY] } });
    const b = await (await repoApi({ request: { url: "https://x/api/repo?name=acme/rocket" }, env: freqEnv })).json();
    assert.equal(b.repo.scope, "90d");
  });
});

describe("page meta", () => {
  it("summarises a repo and noindexes unknown ones", () => {
    const m = repoMeta("acme/rocket", HISTORY);
    assert.match(m.title, /acme\/rocket: trending 12 days/);
    assert.match(m.description, /best rank #1/);
    assert.match(m.description, /peak \+4\.2k stars/);
    assert.ok(m.description.length <= 200);
    assert.equal(m.noindex, undefined);
    assert.equal(repoMeta("x/y", null).noindex, true);
  });

  it("describes a day with and without stats", () => {
    const m = dayMeta("2026-12-01", { count: 25, gained: 15300, lead: "Rust", top: { name: "acme/rocket", gain: 3000 } });
    assert.match(m.title, /December 1, 2026/);
    assert.match(m.description, /25 repos gained 15k stars/);
    assert.match(m.description, /Rust led/);
    assert.match(dayMeta("2026-12-01", null).description, /as it was on December 1, 2026/);
  });

  it("names the recap week", () => {
    assert.match(recapMeta("2026-W50").title, /2026-W50/);
    assert.ok(DEFAULT_META.title.length > 0);
  });
});

describe("sitemap and robots", () => {
  it("lists days and repos with absolute urls", async () => {
    const env = makeEnv({
      "index.json": { availableDates: ["2026-12-02", "2026-12-01"] },
      "analytics/names.json": { repos: [["acme/rocket", 12, "Rust", "2026-12-02"]] },
    }, { SITE_URL: "https://snack.example" });
    const res = await sitemap({ request: { url: "https://preview.pages.dev/sitemap.xml" }, env });
    const xml = await res.text();
    assert.ok(xml.includes("<loc>https://snack.example/archive/2026-12-01</loc>"));
    assert.ok(xml.includes("<loc>https://snack.example/repo/acme/rocket</loc>"));
    assert.ok(xml.includes("<loc>https://snack.example/recap</loc>"));
    assert.ok(!xml.includes("preview.pages.dev"));
  });

  it("works before analytics exist", async () => {
    const res = await sitemap({ request: { url: "https://snack.example/sitemap.xml" }, env: makeEnv() });
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes("<loc>https://snack.example/</loc>"));
  });

  it("robots blocks auth + saved and points at the sitemap", async () => {
    const txt = await (await robots({ request: { url: "https://snack.example/robots.txt" }, env: {} })).text();
    assert.match(txt, /Disallow: \/api\/auth\//);
    assert.match(txt, /Disallow: \/saved/);
    assert.match(txt, /Sitemap: https:\/\/snack\.example\/sitemap\.xml/);
  });
});

describe("feed", () => {
  const repos = [{ name: "acme/rocket", rank: 1, description: "x & y", language: "Rust", stars: 10, todayStars: 5 }];

  it("scopes the channel to language and period", () => {
    const xml = buildFeed(repos, { date: "2026-12-01", period: "weekly", lang: "rust", origin: "https://s.example" });
    assert.match(xml, /rust weekly/);
    assert.ok(xml.includes("https://s.example/repo/acme/rocket"));
    assert.ok(xml.includes("x &amp; y"));
    assert.ok(xml.includes("-weekly-rust</guid>"));
  });
});

describe("language pages", async () => {
  const { langMeta } = await import("../functions/lib/page-meta.js");
  const { onRequestGet: langPage } = await import("../functions/lang/[[path]].js");

  it("describes a language with its leader", () => {
    const m = langMeta("Rust", { repos: 40, leader: "acme/rocket", leaderDays: 12 });
    assert.match(m.title, /^Rust on GitHub Trending/);
    assert.match(m.description, /40 Rust repos/);
    assert.match(m.description, /acme\/rocket leads with 12 days/);
    assert.match(langMeta(null).title, /^Languages/);
  });

  it("resolves pretty paths and renders meta into the shell", async () => {
    let served;
    const env = makeEnv({
      "index.json": { languages: ["jupyter notebook", "rust"] },
      "analytics/names.json": { fields: ["name", "count", "language"], repos: [["nb/one", 5, "Jupyter Notebook"], ["r/x", 3, "Rust"]] },
    });
    env.ASSETS = { fetch: async () => new Response("<html><head><title>x</title></head><body></body></html>", { headers: { "Content-Type": "text/html" } }) };
    globalThis.HTMLRewriter ??= class {
      on(sel, h) { (this.h ||= []).push([sel, h]); return this; }
      transform(res) { served = this.h; return res; }
    };
    const res = await langPage({ request: new Request("https://s.example/lang/jupyter-notebook"), env, params: { path: ["jupyter-notebook"] } });
    assert.equal(res.status, 200);
    let title;
    served.find(([sel]) => sel === "title")[1].element({ setInnerContent: (v) => (title = v) });
    assert.equal(title, "Jupyter Notebook on GitHub Trending · Snacklist");
  });

  it("spells the language properly before the all-time index exists", async () => {
    let served;
    globalThis.HTMLRewriter = class {
      on(sel, h) { (this.h ||= []).push([sel, h]); return this; }
      transform(res) { served = this.h; return res; }
    };
    const env = makeEnv({
      "index.json": { languages: ["c#"] },
      "analytics/language-trends.json": { trends: { "C#": [] } },
    });
    env.ASSETS = { fetch: async () => new Response("<html></html>") };
    await langPage({ request: new Request("https://s.example/lang/c%23"), env, params: { path: ["c%23"] } });
    let title;
    served.find(([sel]) => sel === "title")[1].element({ setInnerContent: (v) => (title = v) });
    assert.equal(title, "C# on GitHub Trending · Snacklist");
  });

  it("lists language pages in the sitemap", async () => {
    const env = makeEnv({ "index.json": { availableDates: ["2026-12-02"], languages: ["c#", "jupyter notebook"] } });
    const xml = await (await sitemap({ request: { url: "https://s.example/sitemap.xml" }, env })).text();
    assert.ok(xml.includes("<loc>https://s.example/lang/c%23</loc>"));
    assert.ok(xml.includes("<loc>https://s.example/lang/jupyter-notebook</loc>"));
  });
});

describe("edge cache", async () => {
  const { edgeCached } = await import("../functions/lib/edge-cache.js");
  const fakeCache = () => {
    const store = new Map();
    return { store, match: async (req) => store.get(req.url)?.clone(), put: async (req, res) => void store.set(req.url, res) };
  };

  it("builds once, then serves public responses from the cache", async () => {
    const cache = fakeCache();
    globalThis.caches = { default: cache };
    let builds = 0;
    const build = async () => (builds++, new Response("x", { headers: { "Cache-Control": "public, max-age=60" } }));
    const ctx = { request: new Request("https://s.example/api/search?q=ab") };
    await edgeCached(ctx, build);
    const second = await edgeCached(ctx, build);
    assert.equal(builds, 1);
    assert.equal(await second.text(), "x");
    delete globalThis.caches;
  });

  it("never caches errors or private responses", async () => {
    const cache = fakeCache();
    globalThis.caches = { default: cache };
    await edgeCached({ request: new Request("https://s.example/a") }, async () => new Response("no", { status: 500, headers: { "Cache-Control": "public, max-age=60" } }));
    await edgeCached({ request: new Request("https://s.example/b") }, async () => new Response("me", { headers: { "Cache-Control": "private, no-store" } }));
    assert.equal(cache.store.size, 0);
    delete globalThis.caches;
  });
});

describe("page canonicals and soft 404s", async () => {
  const { onRequestGet: repoPage } = await import("../functions/repo/[[path]].js");
  const { onRequestGet: archivePage } = await import("../functions/archive/[[path]].js");
  const { isValidDate } = await import("../functions/lib/http.js");

  function capture() {
    const seen = {};
    globalThis.HTMLRewriter = class {
      on(sel, h) { (this.h ||= []).push([sel, h]); return this; }
      transform(res) {
        for (const [sel, h] of this.h) {
          h.element?.({
            setInnerContent: (v) => (seen[sel] = v),
            setAttribute: (k, v) => (seen[`${sel}@${k}`] = v),
            append: (v) => (seen[`${sel}+`] = v),
          });
        }
        return res;
      }
    };
    return seen;
  }
  const shellEnv = (store) => Object.assign(makeEnv(store), { ASSETS: { fetch: async () => new Response("<html></html>") } });

  it("canonicalises extra repo path segments", async () => {
    const seen = capture();
    const env = shellEnv({ "analytics/history/a.json": { repos: { "acme/rocket": HISTORY } } });
    await repoPage({ request: new Request("https://s.example/repo/acme/rocket/extra"), env, params: { path: ["acme", "rocket", "extra"] } });
    assert.equal(seen['link[rel="canonical"]@href'], "https://s.example/repo/acme/rocket");
  });

  it("noindexes impossible and unarchived dates", async () => {
    const env = shellEnv({ "index.json": { availableDates: ["2026-12-01"] } });
    for (const d of ["2026-02-31", "2026-11-30", "foo"]) {
      const seen = capture();
      await archivePage({ request: new Request(`https://s.example/archive/${d}`), env, params: { path: [d] } });
      assert.match(seen["head+"] || "", /noindex/, d);
    }
    const seen = capture();
    await archivePage({ request: new Request("https://s.example/archive/2026-12-01"), env, params: { path: ["2026-12-01"] } });
    assert.equal(seen["head+"], undefined);
  });

  it("validates real calendar dates", () => {
    assert.equal(isValidDate("2026-02-31"), false);
    assert.equal(isValidDate("2028-02-29"), true);
    assert.equal(isValidDate("2026-13-01"), false);
  });
});
