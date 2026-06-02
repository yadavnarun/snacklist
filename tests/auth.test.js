import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signJWT, verifyJWT, parseCookie } from "../functions/lib/auth.js";

const TEST_SECRET = "test-secret-key-minimum-32-chars!!";

describe("JWT sign and verify", () => {
  it("signs and verifies a valid token", async () => {
    const payload = { sub: 12345, username: "octocat", avatar: "https://example.com/avatar.png" };
    const token = await signJWT(payload, TEST_SECRET);
    assert.equal(typeof token, "string");
    assert.equal(token.split(".").length, 3);

    const decoded = await verifyJWT(token, TEST_SECRET);
    assert.equal(decoded.sub, 12345);
    assert.equal(decoded.username, "octocat");
    assert.ok(decoded.iat);
    assert.ok(decoded.exp);
    assert.ok(decoded.exp > decoded.iat);
  });

  it("rejects a tampered token", async () => {
    const token = await signJWT({ sub: 1 }, TEST_SECRET);
    const parts = token.split(".");
    parts[1] = parts[1].slice(0, -2) + "XX";
    const tampered = parts.join(".");
    const result = await verifyJWT(tampered, TEST_SECRET);
    assert.equal(result, null);
  });

  it("rejects an expired token", async () => {
    const payload = { sub: 1, username: "test", avatar: "" };
    const token = await signJWT(payload, TEST_SECRET, -1);
    const result = await verifyJWT(token, TEST_SECRET);
    assert.equal(result, null);
  });

  it("rejects a token signed with wrong secret", async () => {
    const token = await signJWT({ sub: 1 }, TEST_SECRET);
    const result = await verifyJWT(token, "wrong-secret-that-is-long-enough!!");
    assert.equal(result, null);
  });
});

describe("parseCookie", () => {
  it("parses a cookie string", () => {
    const val = parseCookie("foo=bar; snacklist_session=abc123; baz=qux", "snacklist_session");
    assert.equal(val, "abc123");
  });

  it("returns null for missing cookie", () => {
    const val = parseCookie("foo=bar", "snacklist_session");
    assert.equal(val, null);
  });

  it("returns null for empty string", () => {
    assert.equal(parseCookie("", "snacklist_session"), null);
    assert.equal(parseCookie(null, "snacklist_session"), null);
  });
});
