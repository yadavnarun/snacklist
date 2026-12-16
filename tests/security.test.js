import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { signJWT } from "../functions/lib/auth.js";
import { encryptToken, decryptToken } from "../functions/lib/token-crypto.js";
import { isValidRepoName, siteOrigin } from "../functions/lib/http.js";
import { onRequestPut as putBookmarks, MAX_BOOKMARKS } from "../functions/api/bookmarks.js";
import { onRequestPost as githubStar } from "../functions/api/github-star.js";
import { rankMatches } from "../functions/api/search.js";
import { getDateRange } from "../functions/api/archive.js";

const SECRET = "test-secret-key-minimum-32-chars!!";
const env0 = { JWT_SECRET: SECRET };

describe("token encryption", () => {
  it("round-trips and never stores plain text", async () => {
    const stored = await encryptToken("gho_abc123", env0);
    assert.ok(stored.startsWith("v1:"));
    assert.ok(!stored.includes("gho_abc123"));
    assert.equal(await decryptToken(stored, env0), "gho_abc123");
  });

  it("uses a random IV per encryption", async () => {
    assert.notEqual(await encryptToken("x", env0), await encryptToken("x", env0));
  });

  it("reads legacy plain-text rows", async () => {
    assert.equal(await decryptToken("gho_legacy", env0), "gho_legacy");
  });

  it("returns null when the key is wrong or data is tampered", async () => {
    const stored = await encryptToken("gho_abc", env0);
    assert.equal(await decryptToken(stored, { JWT_SECRET: "another-secret-another-secret-123" }), null);
    assert.equal(await decryptToken(stored.slice(0, -4) + "AAAA", env0), null);
  });

  it("prefers TOKEN_ENCRYPTION_KEY over JWT_SECRET", async () => {
    const env = { JWT_SECRET: SECRET, TOKEN_ENCRYPTION_KEY: "dedicated-key-dedicated-key-1234" };
    const stored = await encryptToken("t", env);
    assert.equal(await decryptToken(stored, env0), null);
    assert.equal(await decryptToken(stored, env), "t");
  });
});

describe("input validation", () => {
  it("accepts real repo names and rejects junk", () => {
    for (const ok of ["facebook/react", "a-b/c.d_e", "x/y"]) assert.ok(isValidRepoName(ok), ok);
    for (const bad of ["no-slash", "a/b/c", "a/../b", "/x", "x/", "a b/c", "<s>/x", "", null, 42]) {
      assert.ok(!isValidRepoName(bad), String(bad));
    }
  });

  it("siteOrigin prefers SITE_URL, else request origin", () => {
    const req = { url: "https://preview.example.dev/api/auth/login" };
    assert.equal(siteOrigin(req, {}), "https://preview.example.dev");
    assert.equal(siteOrigin(req, { SITE_URL: "https://snack.example/" }), "https://snack.example");
  });

  it("archive date range is UTC-stable", () => {
    assert.deepEqual(getDateRange("2026-03-07", "2026-03-10"), ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"]);
    assert.equal(getDateRange("2026-01-01", "2026-12-31").length, 365);
  });
});

function recordingDB() {
  const calls = [];
  const stmt = (sql) => ({
    sql,
    binds: [],
    bind(...a) { this.binds = a; return this; },
    async run() { calls.push(this); return { success: true }; },
    async all() { calls.push(this); return { results: [] }; },
  });
  return { calls, prepare: stmt, async batch(stmts) { calls.push(...stmts); } };
}

async function authedPut(body, db) {
  const token = await signJWT({ sub: 1 }, SECRET);
  return putBookmarks({
    request: new Request("https://x.test/api/bookmarks", {
      method: "PUT",
      headers: { Cookie: `snacklist_session=${token}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env: { JWT_SECRET: SECRET, DB: db },
  });
}

describe("PUT /api/bookmarks", () => {
  it("dedupes repos before inserting", async () => {
    const db = recordingDB();
    const res = await authedPut({ bookmarks: ["a/b", "a/b", "c/d"] }, db);
    assert.equal((await res.json()).count, 2);
    const inserts = db.calls.filter((c) => c.sql.includes("INSERT"));
    assert.equal(inserts.length, 1); // one multi-row statement
    assert.equal((inserts[0].sql.match(/\(\?, \?\)/g) || []).length, 2);
  });

  it("rejects oversized payloads", async () => {
    const many = Array.from({ length: MAX_BOOKMARKS + 1 }, (_, i) => `o/r${i}`);
    assert.equal((await authedPut({ bookmarks: many }, recordingDB())).status, 413);
  });

  it("rejects malformed JSON and path-like names", async () => {
    assert.equal((await authedPut("{nope", recordingDB())).status, 400);
    assert.equal((await authedPut({ bookmarks: ["a/../b"] }, recordingDB())).status, 400);
  });

  it("is never cacheable", async () => {
    const res = await authedPut({ bookmarks: [] }, recordingDB());
    assert.match(res.headers.get("Cache-Control"), /no-store/);
  });
});

describe("POST /api/github-star list sync", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  // A fake GitHub: the repo lives in the user's "work" list and "snacklist" list.
  function fakeGitHub(memberships, opts = {}) {
    const mutations = [];
    const restCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).startsWith("https://api.github.com/user/starred/")) {
        restCalls.push(init.method);
        return new Response(null, { status: 204 });
      }
      const { query, variables } = JSON.parse(init.body);
      const reply = (data) => new Response(JSON.stringify({ data }), { status: 200 });
      if (query.includes("updateUserListsForItem")) {
        mutations.push(variables.listIds);
        return reply({ updateUserListsForItem: { clientMutationId: null } });
      }
      if (query.includes("repository(owner")) return reply({ repository: { id: "R_1" } });
      const items = (id) => ({ nodes: memberships.includes(id) ? [{ nameWithOwner: "acme/rocket" }] : [], pageInfo: { hasNextPage: false, endCursor: null } });
      if (query.includes("node(id")) return reply({ node: { items: items(variables.id) } });
      if (query.includes("viewer { lists")) {
        const nodes = (opts.lists || ["L_work", "L_snack", "L_other"]).map((id) => ({ id, name: id === "L_snack" ? "snacklist" : id, items: items(id) }));
        return reply({ viewer: { lists: { pageInfo: { hasNextPage: !!opts.moreLists }, nodes } } });
      }
      throw new Error(`unexpected query ${query}`);
    };
    return { mutations, restCalls };
  }

  async function call(action) {
    const encrypted = await encryptToken("gho_test", env0);
    const db = {
      prepare: () => ({
        bind() { return this; },
        async all() { return { results: [{ access_token: encrypted, github_list_id: "L_snack" }] }; },
        async run() { return {}; },
      }),
    };
    const jwt = await signJWT({ sub: 1 }, SECRET);
    return githubStar({
      request: new Request("https://x.test/api/github-star", {
        method: "POST",
        headers: { Cookie: `snacklist_session=${jwt}` },
        body: JSON.stringify({ repo: "acme/rocket", action }),
      }),
      env: { JWT_SECRET: SECRET, DB: db },
    });
  }

  it("unbookmarking keeps the repo in the user's other lists and keeps the star", async () => {
    const gh = fakeGitHub(["L_work", "L_snack"]);
    const res = await call("unstar");
    assert.equal(res.status, 200);
    assert.deepEqual(gh.mutations, [["L_work"]]);
    assert.deepEqual(gh.restCalls, []);
  });

  it("bookmarking stars and appends snacklist without dropping other lists", async () => {
    const gh = fakeGitHub(["L_work"]);
    const res = await call("star");
    assert.equal(res.status, 200);
    assert.deepEqual(gh.restCalls, ["PUT"]);
    assert.deepEqual(gh.mutations, [["L_work", "L_snack"]]);
  });

  it("refuses to edit memberships when it can't see every list (fails closed)", async () => {
    const gh = fakeGitHub(["L_work"], { moreLists: true });
    const res = await call("star");
    assert.equal(res.status, 409);
    assert.deepEqual(gh.mutations, []);
    assert.ok(!(await res.json()).error.includes("L_"), "no internal details leak");
  });

  it("reads all list memberships in one GitHub call (subrequest budget)", async () => {
    const lists = Array.from({ length: 60 }, (_, i) => `L_${i}`).concat("L_snack");
    const gh = fakeGitHub(["L_3"], { lists });
    let graphqlCalls = 0;
    const inner = globalThis.fetch;
    globalThis.fetch = (url, init) => (String(url).includes("graphql") && graphqlCalls++, inner(url, init));
    const res = await call("star");
    assert.equal(res.status, 200);
    assert.deepEqual(gh.mutations, [["L_3", "L_snack"]]);
    assert.ok(graphqlCalls <= 4, `expected a handful of GraphQL calls for 61 lists, got ${graphqlCalls}`);
  });

  it("bookmarking an already-listed repo makes no list mutation", async () => {
    const gh = fakeGitHub(["L_snack"]);
    await call("star");
    assert.deepEqual(gh.mutations, []);
  });
});

describe("search ranking", () => {
  const repos = [
    { name: "x/reactive-lib", description: "", count: 1 },
    { name: "facebook/react", description: "UI library", count: 2 },
    { name: "y/thing", description: "works with react", count: 30 },
  ];
  it("puts exact short-name matches first, description matches last", () => {
    assert.deepEqual(rankMatches(repos, "react").map((r) => r.name), ["facebook/react", "x/reactive-lib", "y/thing"]);
  });
});

describe("PUT/DELETE /api/bookmarks/:owner/:repo", () => {
  it("adds idempotently, enforces the cap, and validates names", async () => {
    const { onRequestPut, onRequestDelete } = await import("../functions/api/bookmarks/[[repo]].js");
    const jwt = await signJWT({ sub: 7 }, SECRET);
    const req = (method) => new Request("https://x.test/api/bookmarks/a/b", { method, headers: { Cookie: `snacklist_session=${jwt}` } });
    const db = (count) => {
      const calls = [];
      return {
        calls,
        prepare: (sql) => ({ bind() { return this; }, async all() { return { results: [{ n: count }] }; }, async run() { calls.push(sql); return {}; } }),
      };
    };

    const ok = db(3);
    assert.equal((await onRequestPut({ request: req("PUT"), env: { JWT_SECRET: SECRET, DB: ok }, params: { repo: ["a", "b"] } })).status, 200);
    assert.match(ok.calls[0], /INSERT OR IGNORE/);

    const full = db(MAX_BOOKMARKS);
    assert.equal((await onRequestPut({ request: req("PUT"), env: { JWT_SECRET: SECRET, DB: full }, params: { repo: ["a", "b"] } })).status, 413);
    assert.equal(full.calls.length, 0);

    assert.equal((await onRequestDelete({ request: req("DELETE"), env: { JWT_SECRET: SECRET, DB: db(0) }, params: { repo: ["a", "..", "b"] } })).status, 400);
    assert.equal((await onRequestPut({ request: new Request("https://x.test/x", { method: "PUT" }), env: { JWT_SECRET: SECRET, DB: db(0) }, params: { repo: ["a", "b"] } })).status, 401);
  });
});

describe("API middleware", async () => {
  const { onRequest } = await import("../functions/api/_middleware.js");
  const ok = async () => new Response("ok");
  const run = (method, url, headers = {}) => onRequest({ request: new Request(url, { method, headers }), next: ok, env: {} });

  it("allows HEAD on read endpoints (feed validators, link checkers)", async () => {
    assert.equal((await run("HEAD", "https://s.example/api/feed")).status, 200);
  });

  it("rejects cross-origin writes even with a cookie (CSRF from sibling subdomains)", async () => {
    assert.equal((await run("POST", "https://s.example/api/github-star", { Origin: "https://evil.example.com" })).status, 403);
    assert.equal((await run("PUT", "https://s.example/api/bookmarks", { Origin: "https://s.example" })).status, 200);
    assert.equal((await run("PUT", "https://s.example/api/bookmarks")).status, 200); // non-browser clients send no Origin
  });

  it("keeps the seed endpoint off in production", async () => {
    assert.equal((await run("PUT", "https://snacklist.example/api/_seed?key=x")).status, 405);
  });
});
