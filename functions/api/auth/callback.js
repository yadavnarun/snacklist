import { signJWT, parseCookie, setSessionCookie } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (!code || !state) {
    return new Response("Missing code or state", { status: 400 });
  }

  const savedState = parseCookie(request.headers.get("Cookie"), "snacklist_oauth_state");
  if (!savedState || savedState !== state) {
    return new Response("Invalid state parameter", { status: 403 });
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  const tokenData = await tokenRes.json();
  if (tokenData.error || !tokenData.access_token) {
    return new Response(`OAuth error: ${tokenData.error_description || tokenData.error}`, { status: 400 });
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
    },
  });

  if (!userRes.ok) {
    return new Response("Failed to fetch GitHub profile", { status: 502 });
  }

  const ghUser = await userRes.json();
  const { id: github_id, login: username, avatar_url } = ghUser;

  await env.DB.prepare(
    `INSERT INTO users (github_id, username, avatar_url, last_login)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(github_id) DO UPDATE SET
       username = excluded.username,
       avatar_url = excluded.avatar_url,
       last_login = datetime('now')`
  ).bind(github_id, username, avatar_url).run();

  const jwt = await signJWT(
    { sub: github_id, username, avatar: avatar_url },
    env.JWT_SECRET
  );

  const siteUrl = env.SITE_URL || "https://snacklist.narun.in";

  return new Response(null, {
    status: 302,
    headers: {
      Location: `${siteUrl}/#/bookmarks`,
      "Set-Cookie": setSessionCookie(jwt),
    },
  });
}
