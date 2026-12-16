#!/usr/bin/env node
// Browser smoke test: loads every route in headless Chrome at desktop and phone widths, clicks
// through the nav, and fails on console errors, uncaught exceptions, blank views or horizontal
// overflow. Read-only: it only issues GETs and never signs in.
//
//   npm run dev & npm run seed      # local
//   npm run smoke                   # BASE=http://localhost:8788 by default
//   BASE=https://example.com npm run smoke
//   CHROME=/path/to/chrome npm run smoke

import { launch, sleep } from "./lib/chrome.mjs";

const BASE = (process.env.BASE || "http://localhost:8788").replace(/\/+$/, "");
const WIDTHS = [390, 1280];

const getJSON = (path) => fetch(BASE + path).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const meta = await getJSON("/api/meta");
if (!meta?.availableDates?.length) {
  const res = await fetch(`${BASE}/api/meta`).catch((e) => ({ status: e.message, headers: new Headers() }));
  console.error(`No data at ${BASE}/api/meta (HTTP ${res.status}${res.headers.get("cf-mitigated") ? `, cf-mitigated: ${res.headers.get("cf-mitigated")}` : ""}). Locally: start the dev server and run the seeder first.`);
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

let page;
let pageErrors = [];
const failures = [];
try {
  page = await launch({ onError: (m) => pageErrors.push(m) });
  const { send, evaluate, settle } = page;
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
  await page?.close();
}

if (failures.length) {
  console.error(`\n${failures.length} smoke failure(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nSmoke OK: ${routes.length} routes × ${WIDTHS.length} widths + nav against ${BASE}`);
