#!/usr/bin/env node
// Regenerates the README hero banner and screenshots in docs/media/ from a running site.
// Read-only (GETs only). The banner is docs/media/banner.html filled with live archive data.
//
//   BASE=https://snacklist.narun.in npm run screenshots
//
// The repo shown is whichever has trended most often, so the history chart is full.

import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./lib/chrome.mjs";
import { addDays, isoWeek, langHref } from "../public/js/lib/format.js";

const BASE = (process.env.BASE || "http://localhost:8788").replace(/\/+$/, "");
const OUT = new URL("../docs/media/", import.meta.url);
const getJSON = (path) => fetch(BASE + path).then((r) => (r.ok ? r.json() : null));

const [freq, meta] = await Promise.all([getJSON("/api/analytics?type=frequency"), getJSON("/api/meta")]);
const topRepo = freq?.repos?.[0]?.name;
const topLang = freq?.repos?.[0]?.language;
if (!topRepo || !meta?.availableDates?.length) throw new Error(`No analytics at ${BASE}; is the site seeded?`);
// The last complete week reads better than one in progress.
const lastWeek = isoWeek(addDays(meta.availableDates[0], -7));
const langPage = langHref(topLang || meta.languages[0]);

const DESKTOP = { width: 1280, height: 820, mobile: false };
const PHONE = { width: 390, height: 844, mobile: true };

// name, path, viewport, theme, optional in-page setup run after the view settles.
const SHOTS = [
  ["today-dark", "/", DESKTOP, "dark"],
  ["today-light", "/", DESKTOP, "light"],
  ["repo-dark", `/repo/${topRepo}`, DESKTOP, "dark"],
  ["repo-light", `/repo/${topRepo}`, DESKTOP, "light"],
  ["insights-dark", "/insights?range=all", DESKTOP, "dark"],
  ["insights-light", "/insights?range=all", DESKTOP, "light"],
  ["archive-dark", "/archive", DESKTOP, "dark"],
  ["archive-light", "/archive", DESKTOP, "light"],
  ["recap-dark", `/recap/${lastWeek}`, DESKTOP, "dark"],
  ["recap-light", `/recap/${lastWeek}`, DESKTOP, "light"],
  ["lang-dark", langPage, DESKTOP, "dark"],
  ["lang-light", langPage, DESKTOP, "light"],
  ["palette-dark", "/", DESKTOP, "dark", `document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true, bubbles: true }))`],
  ["palette-light", "/", DESKTOP, "light", `document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true, bubbles: true }))`],
  ["phone-today-dark", "/", PHONE, "dark"],
  ["phone-today-light", "/", PHONE, "light"],
  ["phone-repo-dark", `/repo/${topRepo}`, PHONE, "dark"],
  ["phone-repo-light", `/repo/${topRepo}`, PHONE, "light"],
];

const WEEKS = 26;
const MAX_ARCHIVE_DAYS = 90; // /api/archive window limit


/** Live numbers for the banner: stats from the summary, stars gained per archived day. */
async function bannerData() {
  const summary = await getJSON("/api/analytics?type=summary");
  const end = meta.availableDates[0];
  const start = addDays(end, -(WEEKS * 7 + 6));
  const days = {};
  for (let from = start; from <= end; from = addDays(from, MAX_ARCHIVE_DAYS)) {
    const to = [addDays(from, MAX_ARCHIVE_DAYS - 1), end].sort()[0];
    const res = await getJSON(`/api/archive?from=${from}&to=${to}&period=daily`);
    for (const snap of res?.snapshots || []) days[snap.date] = snap.repos.reduce((s, r) => s + (r.todayStars || 0), 0);
  }
  return {
    end, weeks: WEEKS, days,
    stats: [[summary.daysArchived, "days archived"], [summary.totalReposTracked, "repos tracked"], [summary.languagesTracked, "languages"]],
  };
}

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const page = await launch({ onError: (m) => console.warn("  page error:", m) });
try {
  if (!only.length || only.some((o) => "banner".startsWith(o))) {
    const data = await bannerData();
    for (const theme of ["dark", "light"]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 400, deviceScaleFactor: 2, mobile: false });
      await page.send("Page.navigate", { url: new URL("banner.html", OUT).href });
      await page.evaluate(`new Promise((ok) => (function wait() { document.readyState === "complete" && typeof render === "function" ? ok() : setTimeout(wait, 50); })())`);
      await page.evaluate(`render(${JSON.stringify({ ...data, theme })})`);
      await sleep(300);
      const { result } = await page.send("Page.captureScreenshot", { format: "webp", quality: 90 });
      writeFileSync(new URL(`banner-${theme}.webp`, OUT), Buffer.from(result.data, "base64"));
      console.log(`✓ banner-${theme}  ${Object.keys(data.days).length} archived days`);
    }
    // GitHub's repo social preview: PNG/JPG only, 1280×640 recommended. Same banner, taller canvas.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 640, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.navigate", { url: new URL("banner.html", OUT).href });
    await page.evaluate(`new Promise((ok) => (function wait() { document.readyState === "complete" && typeof render === "function" ? ok() : setTimeout(wait, 50); })())`);
    await page.evaluate(`document.documentElement.style.setProperty("--h", "640px"); render(${JSON.stringify({ ...data, theme: "dark" })})`);
    await sleep(300);
    const { result } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(new URL("social-preview.png", OUT), Buffer.from(result.data, "base64"));
    console.log("✓ social-preview.png (upload in repo Settings → Social preview)");
  }
  for (const [name, path, vp, theme, setup] of SHOTS) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 2, mobile: vp.mobile });
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }] });
    await page.send("Page.navigate", { url: BASE + path });
    await sleep(400);
    await page.settle();
    // Fonts, avatars, then one frame for layout to settle.
    await page.evaluate(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))])`);
    if (setup) {
      await page.evaluate(setup);
      await sleep(250);
      await page.evaluate(`(async () => { const i = document.querySelector("dialog[open] input"); if (i) { i.value = "agent"; i.dispatchEvent(new Event("input", { bubbles: true })); } })()`);
      await sleep(900);
    }
    await sleep(300);
    const { result } = await page.send("Page.captureScreenshot", { format: "webp", quality: 86 });
    writeFileSync(new URL(`${name}.webp`, OUT), Buffer.from(result.data, "base64"));
    console.log(`✓ ${name}  ${BASE}${path}`);
  }
} finally {
  await page.close();
}
