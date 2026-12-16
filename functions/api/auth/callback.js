import { signJWT, parseCookie, setSessionCookie } from "../../lib/auth.js";
import { siteOrigin, isValidRepoName } from "../../lib/http.js";
import { insertBookmarks } from "../../lib/bookmarks-db.js";
import { MAX_BOOKMARKS } from "../bookmarks.js";
import { encryptToken } from "../../lib/token-crypto.js";
import { ghHeaders, findOrCreateList, listRepos } from "../../lib/github.js";

const CLEAR_STATE = "snacklist_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/callback; Max-Age=0";

function fail(message, status) {
  return new Response(message, { status, headers: { "Set-Cookie": CLEAR_STATE } });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return fail("Missing code or state", 400);

  const savedState = parseCookie(request.headers.get("Cookie"), "snacklist_oauth_state");
  if (!savedState || savedState !== state) return fail("Invalid state parameter", 403);

  const origin = siteOrigin(request, env);

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${origin}/api/auth/callback`,
    }),
  });
  const tokenData = await tokenRes.json().catch(() => ({ error: "invalid_response" }));
  if (tokenData.error || !tokenData.access_token) {
    return fail("GitHub sign-in failed. Please try again.", 400);
  }
  const accessToken = tokenData.access_token;

  const userRes = await fetch("https://api.github.com/user", { headers: ghHeaders(accessToken) });
  if (!userRes.ok) return fail("Failed to fetch GitHub profile", 502);
  const { id: github_id, login: username, avatar_url } = await userRes.json();

  await env.DB.prepare(
    `INSERT INTO users (github_id, username, avatar_url, access_token, last_login)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(github_id) DO UPDATE SET
       username = excluded.username,
       avatar_url = excluded.avatar_url,
       access_token = excluded.access_token,
       last_login = datetime('now')`
  ).bind(github_id, username, avatar_url, await encryptToken(accessToken, env)).run();

  // Pull the user's "snacklist" star list into bookmarks (never their full star history).
  // Sync failures must not block sign-in.
  try {
    const listId = await findOrCreateList(accessToken, `Bookmarks synced from ${new URL(origin).host}`);
    if (listId) {
      await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(listId, github_id).run();
      const repos = (await listRepos(accessToken, listId)).filter(isValidRepoName).slice(0, MAX_BOOKMARKS);
      const stmts = insertBookmarks(env.DB, github_id, repos);
      if (stmts.length) await env.DB.batch(stmts);
    }
  } catch (err) {
    console.error("snacklist list sync failed", err);
  }

  const jwt = await signJWT({ sub: github_id, username, avatar: avatar_url }, env.JWT_SECRET);

  const headers = new Headers({ Location: `${origin}/saved` });
  headers.append("Set-Cookie", setSessionCookie(jwt));
  headers.append("Set-Cookie", CLEAR_STATE);
  return new Response(null, { status: 302, headers });
}
