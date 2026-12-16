// Tiny DOM toolkit. `html` is an auto-escaping tagged template: every interpolated value is
// escaped unless it is itself the result of `html` / `raw`. Arrays are flattened.

class SafeHTML {
  constructor(str) { this.str = str; }
  toString() { return this.str; }
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

function render(v) {
  if (v == null || v === false) return "";
  if (v instanceof SafeHTML) return v.str;
  if (Array.isArray(v)) return v.map(render).join("");
  return escapeHtml(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new SafeHTML(out);
}

/** Trusted markup only (icons, pre-built SVG). Never pass user/remote data. */
export const raw = (s) => new SafeHTML(String(s));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function mount(el, content) {
  el.innerHTML = String(content);
  return el;
}

/** Delegated event listener; handler receives (event, matchedElement). Returns an unsubscribe fn. */
export function on(root, type, selector, handler, opts) {
  const fn = (e) => {
    const t = e.target.closest?.(selector);
    if (t && root.contains(t)) handler(e, t);
  };
  root.addEventListener(type, fn, opts);
  return () => root.removeEventListener(type, fn, opts);
}

let toastTimer;
export function toast(message, { action, onAction, tone = "neutral" } = {}) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  mount(el, html`<span>${message}</span>${action ? html`<button class="toast-action" type="button">${action}</button>` : ""}`);
  el.dataset.tone = tone;
  el.classList.add("show");
  el.querySelector(".toast-action")?.addEventListener("click", () => {
    el.classList.remove("show");
    onAction?.();
  }, { once: true });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), action ? 5000 : 2600);
}

export function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function smoothScroll(y) {
  window.scrollTo({ top: y, behavior: reduceMotion() ? "auto" : "smooth" });
}
