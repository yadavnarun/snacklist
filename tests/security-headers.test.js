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

  it("middleware adds a per-response nonce CSP to pages and a locked-down CSP to everything else", async () => {
    const page = () => middleware({ request: new Request("https://s.example/"), next: async () => new Response("<p>", { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP } }) });
    const html = await page();
    const csp = html.headers.get("Content-Security-Policy");
    // Cloudflare's injected bot-detection script reuses the header's nonce (it embeds a per-request
    // ray id, so a hash can't allow it). Static shells arrive with _headers' CSP; it must be replaced.
    const nonce = csp.match(/script-src 'nonce-([A-Za-z0-9+/=]{22,})' /)?.[1];
    assert.ok(nonce, csp);
    assert.equal(csp.replace(`'nonce-${nonce}' `, ""), CSP);
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), "no unsafe-inline scripts");
    assert.notEqual((await page()).headers.get("Content-Security-Policy"), csp, "nonce must differ per response");
    assert.equal(html.headers.get("Strict-Transport-Security"), BASE_HEADERS["Strict-Transport-Security"]);
    const json = await middleware({ request: new Request("https://s.example/"), next: async () => new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } }) });
    assert.equal(json.headers.get("Content-Security-Policy"), CSP_NON_HTML);
    assert.equal(json.status, 404);
    assert.equal(json.headers.get("X-Content-Type-Options"), "nosniff");
  });

  it("strips the body from HEAD responses", async () => {
    const res = await middleware({
      request: new Request("https://s.example/api/meta", { method: "HEAD" }),
      next: async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "application/json");
    assert.equal(await res.text(), "");
  });

  it("every public GET Function answers HEAD as GET; auth/user endpoints don't", async () => {
    const files = walkFns("functions").filter((f) => !f.includes("/lib/") && !f.endsWith("_middleware.js"));
    for (const f of files) {
      const mod = await import(new URL(`../${f}`, import.meta.url));
      if (!mod.onRequestGet) continue;
      const privateFn = /\/(auth|bookmarks)/.test(f);
      assert.equal(typeof mod.onRequestHead, privateFn ? "undefined" : "function", f);
    }
    const { headFromGet } = await import("../functions/lib/head.js");
    let method;
    await headFromGet((ctx) => ((method = ctx.request.method), new Response("")))({ request: new Request("https://s.example/", { method: "HEAD" }), env: {} });
    assert.equal(method, "GET");
  });

  it("keeps an existing CSP on non-HTML responses", () => {
    const res = withSecurityHeaders(new Response("", { headers: { "Content-Type": "image/svg+xml", "Content-Security-Policy": "x" } }));
    assert.equal(res.headers.get("Content-Security-Policy"), "x");
  });
});

describe("_routes.json", () => {
  const routes = JSON.parse(readFileSync("public/_routes.json", "utf8"));
  const hit = (list, path) => list.some((p) => (p.endsWith("/*") ? path === p.slice(0, -2) || path.startsWith(p.slice(0, -1)) : path === p));
  const matches = (path) => hit(routes.include, path) && !hit(routes.exclude, path);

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
    for (const p of ["/js/main.js", "/js/views/repo.js", "/css/app.css", "/assets/favicon.svg", "/sw.js", "/manifest.json"]) assert.ok(!matches(p), p);
  });

  it("serves every HTML page through the middleware (nonce CSP), including / and SPA fallbacks", () => {
    for (const p of ["/", "/some/unknown/path", "/repo/a/b", "/saved"]) assert.ok(matches(p), p);
  });

  it("excludes every top-level static file and folder", () => {
    for (const f of readdirSync("public").filter((f) => !f.startsWith("_") && f !== "index.html")) {
      const path = statSync(join("public", f)).isDirectory() ? `/${f}/x` : `/${f}`;
      assert.ok(!matches(path), `${path} would invoke Functions`);
    }
  });
});

function walkFns(dir) {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walkFns(join(dir, f)) : [join(dir, f)]));
}
