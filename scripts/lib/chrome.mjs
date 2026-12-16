// Minimal headless-Chrome driver over the DevTools protocol, shared by smoke.mjs and
// screenshots.mjs. No dependencies: Node's built-in WebSocket and fetch.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const CHROME = process.env.CHROME || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find(existsSync);

/** Ready = the view has rendered a heading and no loading skeletons remain. */
const SETTLE = `new Promise((done) => {
  const ready = () => document.querySelector(".view h1") && !document.querySelector(".view .sk");
  const t0 = Date.now();
  (function poll() { ready() || Date.now() - t0 > 12000 ? done(true) : setTimeout(poll, 100); })();
})`;

/**
 * Launches a throwaway headless Chrome profile and returns a page handle.
 * `onError(message)` receives console errors, uncaught exceptions and browser log errors (CSP).
 */
export async function launch({ onError = () => {} } = {}) {
  if (!CHROME) throw new Error("Chrome not found; set CHROME=/path/to/chrome");
  const profile = mkdtempSync(join(tmpdir(), "snack-chrome-"));
  const port = 9500 + Math.floor(Math.random() * 400);
  const proc = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, "--disable-gpu", "--no-first-run", "--hide-scrollbars", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });

  let wsUrl;
  for (let i = 0; i < 75 && !wsUrl; i++) {
    await sleep(200);
    try {
      wsUrl = (await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())).find((t) => t.type === "page")?.webSocketDebuggerUrl;
    } catch {}
  }
  if (!wsUrl) {
    proc.kill();
    throw new Error("Chrome did not start");
  }
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));

  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    } else if (d.method === "Runtime.exceptionThrown") {
      onError(d.params.exceptionDetails.exception?.description?.split("\n")[0] || d.params.exceptionDetails.text);
    } else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") {
      onError(d.params.args.map((a) => a.value ?? a.description).join(" "));
    } else if (d.method === "Log.entryAdded" && d.params.entry.level === "error" && d.params.entry.source !== "network") {
      // Browser-generated errors, e.g. CSP violations, never reach the page's console API.
      onError(`[${d.params.entry.source}] ${d.params.entry.text}`);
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

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");

  return {
    send,
    evaluate,
    settle: () => evaluate(SETTLE),
    async close() {
      ws.close();
      proc.kill();
      await sleep(200);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
