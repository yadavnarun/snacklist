import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signJWT } from "../functions/lib/auth.js";

const TEST_SECRET = "test-secret-key-minimum-32-chars!!";

function makeAuthCookie(token) {
  return `snacklist_session=${token}`;
}

class MockD1 {
  constructor() {
    this.bookmarks = [];
  }

  prepare(sql) {
    const self = this;
    return {
      _sql: sql,
      _binds: [],
      bind(...args) {
        this._binds = args;
        return this;
      },
      async run() {
        const sql = this._sql;
        if (sql.includes("DELETE FROM bookmarks WHERE github_id = ? AND repo_name = ?")) {
          const [gid, repo] = this._binds;
          self.bookmarks = self.bookmarks.filter((b) => !(b.github_id === gid && b.repo_name === repo));
        } else if (sql.includes("DELETE FROM bookmarks WHERE github_id = ?")) {
          const [gid] = this._binds;
          self.bookmarks = self.bookmarks.filter((b) => b.github_id !== gid);
        } else if (/INSERT (OR IGNORE )?INTO bookmarks/.test(sql)) {
          // Multi-row insert: binds are (github_id, repo_name) pairs.
          const rows = (sql.match(/\(\?, \?\)/g) || []).length;
          assert.equal(this._binds.length, rows * 2);
          assert.ok(this._binds.length <= 100, "D1 allows at most 100 bound parameters per query");
          for (let i = 0; i < this._binds.length; i += 2) {
            const [gid, repo] = this._binds.slice(i, i + 2);
            if (!self.bookmarks.find((b) => b.github_id === gid && b.repo_name === repo)) {
              self.bookmarks.push({ github_id: gid, repo_name: repo, created_at: new Date().toISOString() });
            }
          }
        }
        return { success: true };
      },
      async all() {
        if (this._sql.includes("SELECT")) {
          const [gid] = this._binds;
          const results = self.bookmarks.filter((b) => b.github_id === gid);
          return { results };
        }
        return { results: [] };
      },
    };
  }

  async batch(stmts) {
    assert.ok(stmts.length <= 50, "D1 free plan allows 50 queries per invocation");
    for (const s of stmts) await s.run();
  }
}

describe("bookmarks API", () => {
  it("returns 401 without auth", async () => {
    const { onRequestGet } = await import("../functions/api/bookmarks.js");
    const res = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", { headers: {} }),
      env: { JWT_SECRET: TEST_SECRET, DB: new MockD1() },
    });
    assert.equal(res.status, 401);
  });

  it("returns empty bookmarks for new user", async () => {
    const { onRequestGet } = await import("../functions/api/bookmarks.js");
    const token = await signJWT({ sub: 123, username: "test", avatar: "" }, TEST_SECRET);
    const res = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", {
        headers: { Cookie: makeAuthCookie(token) },
      }),
      env: { JWT_SECRET: TEST_SECRET, DB: new MockD1() },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.bookmarks, []);
  });

  it("PUT replaces bookmarks and GET returns them", async () => {
    const { onRequestGet, onRequestPut } = await import("../functions/api/bookmarks.js");
    const db = new MockD1();
    const token = await signJWT({ sub: 456, username: "test", avatar: "" }, TEST_SECRET);
    const env = { JWT_SECRET: TEST_SECRET, DB: db };

    const putRes = await onRequestPut({
      request: new Request("https://x.com/api/bookmarks", {
        method: "PUT",
        headers: { Cookie: makeAuthCookie(token), "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: ["facebook/react", "nodejs/node"] }),
      }),
      env,
    });
    assert.equal(putRes.status, 200);

    const getRes = await onRequestGet({
      request: new Request("https://x.com/api/bookmarks", {
        headers: { Cookie: makeAuthCookie(token) },
      }),
      env,
    });
    const body = await getRes.json();
    assert.equal(body.bookmarks.length, 2);
  });

  it("PUT of the maximum bookmark count stays within D1 per-invocation limits", async () => {
    const { onRequestPut, onRequestGet, MAX_BOOKMARKS } = await import("../functions/api/bookmarks.js");
    const db = new MockD1();
    const token = await signJWT({ sub: 7, username: "big" }, TEST_SECRET);
    const env = { JWT_SECRET: TEST_SECRET, DB: db };
    const many = Array.from({ length: MAX_BOOKMARKS }, (_, i) => `owner${i}/repo${i}`);
    const res = await onRequestPut({
      request: new Request("https://x.com/api/bookmarks", {
        method: "PUT",
        headers: { Cookie: makeAuthCookie(token), "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: many }),
      }),
      env,
    });
    assert.equal(res.status, 200);
    const got = await (await onRequestGet({ request: new Request("https://x.com/api/bookmarks", { headers: { Cookie: makeAuthCookie(token) } }), env })).json();
    assert.equal(got.bookmarks.length, MAX_BOOKMARKS);
  });

  it("PUT rejects invalid bookmark format", async () => {
    const { onRequestPut } = await import("../functions/api/bookmarks.js");
    const token = await signJWT({ sub: 789, username: "test", avatar: "" }, TEST_SECRET);

    const res = await onRequestPut({
      request: new Request("https://x.com/api/bookmarks", {
        method: "PUT",
        headers: { Cookie: makeAuthCookie(token), "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: ["no-slash-repo"] }),
      }),
      env: { JWT_SECRET: TEST_SECRET, DB: new MockD1() },
    });
    assert.equal(res.status, 400);
  });
});
