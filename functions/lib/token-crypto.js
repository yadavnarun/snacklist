// Encrypts GitHub OAuth access tokens at rest in D1 with AES-256-GCM.
// Key: TOKEN_ENCRYPTION_KEY if set, otherwise derived from JWT_SECRET via HKDF so no new
// secret is required. Rows written before encryption existed are plain text; they are still
// readable and get re-encrypted on the user's next sign-in.

const PREFIX = "v1:";
const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getKey(env) {
  const secret = env.TOKEN_ENCRYPTION_KEY || env.JWT_SECRET;
  if (!secret) throw new Error("TOKEN_ENCRYPTION_KEY or JWT_SECRET must be configured");
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("snacklist-token-v1"), info: enc.encode("github-access-token") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptToken(token, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getKey(env);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token)));
  return `${PREFIX}${b64(iv)}.${b64(ct)}`;
}

export async function decryptToken(stored, env) {
  if (!stored) return null;
  if (!stored.startsWith(PREFIX)) return stored; // legacy plain-text row
  try {
    const [ivB64, ctB64] = stored.slice(PREFIX.length).split(".");
    const key = await getKey(env);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(ivB64) }, key, unb64(ctB64));
    return dec.decode(pt);
  } catch {
    return null;
  }
}
