// Single source of truth for response security headers.
// - Function responses get them from functions/_middleware.js.
// - Static assets get them from public/_headers, which tests/security-headers.test.js
//   checks against this module so the two can't drift.

const CSP_DIRECTIVES = {
  "default-src": ["'self'"],
  // Cloudflare Web Analytics injects its beacon from static.cloudflareinsights.com.
  "script-src": ["'self'", "https://static.cloudflareinsights.com"],
  // Inline style attributes carry per-language colours (--c:...); styles can't execute code.
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
  "font-src": ["https://fonts.gstatic.com"],
  "img-src": ["'self'", "data:", "https://avatars.githubusercontent.com"],
  "connect-src": ["'self'", "https://cloudflareinsights.com"],
  "manifest-src": ["'self'"],
  "worker-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

export const CSP = Object.entries(CSP_DIRECTIVES).map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");

/** Locked-down policy for non-HTML responses (JSON, XML, SVG badges). */
export const CSP_NON_HTML = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";

export const BASE_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/**
 * HTML CSP with a fresh nonce. Our own scripts are external and allowed by 'self'; the nonce
 * exists for Cloudflare's injected bot-detection snippet (Bot Fight Mode / JavaScript
 * Detections), which embeds a per-request ray id so no hash can allow it. Cloudflare reads the
 * nonce from this response header and adds it to the scripts it injects.
 */
export function htmlCsp() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));
  return CSP.replace("script-src ", `script-src 'nonce-${nonce}' `);
}

/** Returns a copy of `response` with security headers applied. */
export function withSecurityHeaders(response) {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries(BASE_HEADERS)) res.headers.set(k, v);
  const html = (res.headers.get("Content-Type") || "").includes("text/html");
  // HTML always gets a new nonce (shells fetched from ASSETS arrive with _headers' static CSP);
  // other responses keep any CSP they set themselves.
  if (html) res.headers.set("Content-Security-Policy", htmlCsp());
  else if (!res.headers.has("Content-Security-Policy")) res.headers.set("Content-Security-Policy", CSP_NON_HTML);
  return res;
}
