import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { CSP, CSP_NON_HTML, BASE_HEADERS, withSecurityHeaders } from "../functions/lib/security-headers.js";
import { onRequest as middleware } from "../functions/_middleware.js";

const headersFile = readFileSync("public/_headers", "utf8");
const indexHtml = readFileSync("public/index.html", "utf8");

/** Parses the "/*" block of public/_headers into an object. */
function staticHeaders() {
  const block = headersFile.split(/\n(?=\S)/).find((b) => b.startsWith("/*\n"));
  return Object.fromEntries(block.split("\n").slice(1).filter((l) => l.trim()).map((l) => {
    const i = l.indexOf(":");
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  }));
}

describe("security headers", () => {
  it("static _headers match the Functions middleware exactly", () => {
    assert.deepEqual(staticHeaders(), { ...BASE_HEADERS, "Content-Security-Policy": CSP });
  });

  it("CSP forbids inline script, framing, plugins and base hijacking", () => {
    const scriptSrc = CSP.match(/script-src ([^;]+)/)[1];
    assert.ok(!scriptSrc.includes("unsafe-inline") && !scriptSrc.includes("unsafe-eval"));
    for (const d of ["object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"]) assert.ok(CSP.includes(d), d);
  });

  it("index.html has no inline scripts or inline event handlers", () => {
    assert.equal((indexHtml.match(/<script(?![^>]*\bsrc=)[^>]*>/g) || []).length, 0);
    assert.ok(!/\son[a-z]+="/.test(indexHtml));
  });

  it("every external origin the page loads is allowed by the CSP", () => {
    for (const origin of indexHtml.match(/https:\/\/[a-z0-9.-]+/g) || []) {
      if (origin === "https://github.com") continue; // plain links, not loaded resources
      assert.ok(CSP.includes(origin), `${origin} missing from CSP`);
    }
  });

  it("middleware adds HTML CSP to pages and a locked-down CSP to everything else", async () => {
    const html = await middleware({ next: async () => new Response("<p>", { headers: { "Content-Type": "text/html; charset=utf-8" } }) });
    assert.equal(html.headers.get("Content-Security-Policy"), CSP);
    assert.equal(html.headers.get("Strict-Transport-Security"), BASE_HEADERS["Strict-Transport-Security"]);
    const json = await middleware({ next: async () => new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } }) });
    assert.equal(json.headers.get("Content-Security-Policy"), CSP_NON_HTML);
    assert.equal(json.status, 404);
    assert.equal(json.headers.get("X-Content-Type-Options"), "nosniff");
  });

  it("keeps an existing CSP (pages render the shell, which already carries one)", () => {
    const res = withSecurityHeaders(new Response("", { headers: { "Content-Security-Policy": "x" } }));
    assert.equal(res.headers.get("Content-Security-Policy"), "x");
  });
});

describe("_routes.json", () => {
  const routes = JSON.parse(readFileSync("public/_routes.json", "utf8"));
  const matches = (path) => routes.include.some((p) => (p.endsWith("/*") ? path === p.slice(0, -2) || path.startsWith(p.slice(0, -1)) : path === p));

  // Every function file maps to a URL; each must be routed to Functions or it would 404/SPA-fallback.
  function walk(dir) {
    return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  }
  const urls = walk("functions")
    .map((f) => relative("functions", f))
    .filter((f) => f.endsWith(".js") && !f.startsWith("lib/") && !f.endsWith("_middleware.js"))
    .map((f) => "/" + f.replace(/\.js$/, "").replace(/\/?index$/, "").replace(/\[\[?[a-z]+\]?\]/g, "x"));

  it("routes every Function", () => {
    for (const url of urls) assert.ok(matches(url) || matches(url.replace(/\/x$/, "")), `${url} is not in _routes.json include`);
  });

  it("keeps static assets off Functions (free-tier invocations)", () => {
    for (const p of ["/", "/js/main.js", "/css/app.css", "/assets/favicon.svg", "/sw.js", "/manifest.json"]) assert.ok(!matches(p), p);
  });
});
