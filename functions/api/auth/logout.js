import { clearSessionCookie } from "../../lib/auth.js";
import { privateJson } from "../../lib/http.js";

export async function onRequestPost() {
  return privateJson({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
}
