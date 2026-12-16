#!/usr/bin/env node
// Browser smoke test: loads every route in headless Chrome at desktop and phone widths, clicks
// through the nav, and fails on console errors, uncaught exceptions, blank views or horizontal
// overflow. Read-only: it only issues GETs and never signs in.
//
//   npm run dev & npm run seed      # local
//   npm run smoke                   # BASE=http://localhost:8788 by default
//   BASE=https://example.com npm run smoke
//   CHROME=/path/to/chrome npm run smoke

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = (process.env.BASE || "http://localhost:8788").replace(/\/+$/, "");
const CHROME = process.env.CHROME || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find(existsSync);
const WIDTHS = [390, 1280];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) {
  console.error("Chrome not found; set CHROME=/path/to/chrome");
  process.exit(2);
}

const getJSON = (path) => fetch(BASE + path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const meta = await getJSON("/api/meta");
if (!meta?.availableDates?.length) {
  console.error(`No data at ${BASE}/api/meta. Start the dev server and run the seeder first.`);
  process.exit(2);
}
const today = await getJSON(`/api/trending?date=${meta.availableDates[0]}`);
const repo = today?.repos?.[0]?.name;
const lang = meta.languages?.[0];
const routes = [
  "/", "/?period=weekly", "/archive", `/archive/${meta.availableDates[Math.min(3, meta.availableDates.length - 1)]}`,
  "/recap", "/insights", "/insights?range=90", "/insights?range=all", "/saved", "/lang",
  ...(lang ? [`/lang/${encodeURIComponent(lang.replace(/ /g, "-"))}`] : []),
  ...(repo ? [`/repo/${repo}`] : []),
  "/repo/nobody/nothing-here",
];

const profile = mkdtempSync(join(tmpdir(), "snack-smoke-"));
const port = 9500 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });

let ws;
const failures = [];
try {
  let wsUrl;
  for (let i = 0; i < 75 && !wsUrl; i++) {
    await sleep(200);
    try {
      wsUrl = (await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())).find((t) => t.type === "page")?.webSocketDebuggerUrl;
    } catch {}
  }
  if (!wsUrl) throw new Error("Chrome did not start");
  ws = new WebSocket(wsUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));

  let id = 0;
  const pending = new Map();
  let pageErrors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    } else if (d.method === "Runtime.exceptionThrown") {
      pageErrors.push(d.params.exceptionDetails.exception?.description?.split("\n")[0] || d.params.exceptionDetails.text);
    } else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") {
      pageErrors.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
    } else if (d.method === "Log.entryAdded" && d.params.entry.level === "error" && d.params.entry.source !== "network") {
      // Browser-generated errors, e.g. CSP violations, never reach the page's console API.
      pageErrors.push(`[${d.params.entry.source}] ${d.params.entry.text}`);
    }
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  // A navigation mid-evaluate destroys the context; retry once, then surface the CDP error.
  const evaluate = async (expression, retry = true) => {
    const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (res.result?.result) return res.result.result.value;
    if (retry) {
      await sleep(500);
      return evaluate(expression, false);
    }
    throw new Error(`evaluate failed: ${res.error?.message || JSON.stringify(res.result?.exceptionDetails || res).slice(0, 200)}`);
  };
  const settle = () => evaluate(`new Promise((done) => {
    // Ready = the view has rendered a heading and no loading skeletons remain.
    const ready = () => document.querySelector(".view h1") && !document.querySelector(".view .sk");
    const t0 = Date.now();
    (function poll() { ready() || Date.now() - t0 > 12000 ? done(true) : setTimeout(poll, 100); })();
  })`);
  const inspect = () => evaluate(`(() => {
    const vw = document.documentElement.clientWidth;
    const overflow = [...document.querySelectorAll("body *")]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > vw + 1 && getComputedStyle(e).position !== "fixed"; })
      .filter((e) => !e.closest(".cal-wrap, dialog, details:not([open])"))
      .slice(0, 3).map((e) => e.tagName.toLowerCase() + "." + [...e.classList].join("."));
    return {
      path: location.pathname + location.search,
      h1: document.querySelector(".view h1")?.textContent.trim() || "",
      text: (document.querySelector(".view")?.innerText || "").length,
      current: document.querySelector("[data-nav][aria-current]")?.dataset.nav || null,
      overflow,
    };
  })()`);

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");

  for (const width of WIDTHS) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
    for (const route of routes) {
      pageErrors = [];
      await send("Page.navigate", { url: BASE + route });
      await sleep(300);
      await settle();
      const s = await inspect();
      const problems = [];
      if (!s.h1) problems.push("no <h1> in view");
      if (s.text < 40) problems.push("view is (nearly) empty");
      if (s.overflow.length) problems.push(`overflow: ${s.overflow.join(", ")}`);
      if (pageErrors.length) problems.push(`errors: ${pageErrors.join(" | ")}`);
      console.log(`${problems.length ? "✗" : "✓"} ${width}px ${route}${problems.length ? `  ${problems.join("; ")}` : ""}`);
      if (problems.length) failures.push(`${width}px ${route}: ${problems.join("; ")}`);
    }

    // Client-side navigation through the primary nav, then back.
    const nav = width < 768 ? ".tabbar" : ".nav";
    await send("Page.navigate", { url: BASE + "/" });
    await settle();
    for (const page of ["archive", "recap", "insights", "saved", "today"]) {
      pageErrors = [];
      await evaluate(`document.querySelector('${nav} [data-nav="${page}"]').click()`);
      await sleep(200);
      await settle();
      const s = await inspect();
      const ok = s.current === page && s.h1 && !pageErrors.length;
      console.log(`${ok ? "✓" : "✗"} ${width}px nav → ${page} (${s.path})`);
      if (!ok) failures.push(`${width}px nav → ${page}: current=${s.current} h1="${s.h1}" ${pageErrors.join(" | ")}`);
    }
    await evaluate("history.back()");
    await sleep(200);
    await settle();
    const back = await inspect();
    if (back.current !== "saved") failures.push(`${width}px history.back(): expected saved, got ${back.current}`);
  }
} catch (err) {
  failures.push(`harness: ${err.message}`);
} finally {
  ws?.close();
  chrome.kill();
  await sleep(200);
  rmSync(profile, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} smoke failure(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nSmoke OK: ${routes.length} routes × ${WIDTHS.length} widths + nav against ${BASE}`);
