import { signJWT, parseCookie, setSessionCookie } from "../../lib/auth.js";

const GH_GRAPHQL = "https://api.github.com/graphql";

async function graphql(token, query, variables = {}) {
  const res = await fetch(GH_GRAPHQL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "Snacklist",
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

async function ensureSnacklistList(token, env, githubId) {
  const existing = await graphql(token, `{ viewer { lists(first: 20) { nodes { id name } } } }`);
  const found = existing.data?.viewer?.lists?.nodes?.find((l) => l.name === "snacklist");
  if (found) {
    await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(found.id, githubId).run();
    return found.id;
  }
  const created = await graphql(token, `mutation($name: String!, $desc: String) {
    createUserList(input: { name: $name, description: $desc }) { list { id } }
  }`, { name: "snacklist", desc: "Bookmarks synced from snacklist.narun.in" });
  const listId = created.data?.createUserList?.list?.id;
  if (listId) {
    await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(listId, githubId).run();
  }
  return listId;
}

async function fetchAllStars(token) {
  const repos = [];
  let page = 1;
  while (true) {
    const res = await fetch(`https://api.github.com/user/starred?per_page=100&page=${page}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Snacklist",
      },
    });
    if (!res.ok) break;
    const batch = await res.json();
    if (!batch.length) break;
    for (const r of batch) repos.push(r.full_name);
    if (batch.length < 100) break;
    page++;
  }
  return repos;
}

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

  const accessToken = tokenData.access_token;

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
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
    `INSERT INTO users (github_id, username, avatar_url, access_token, last_login)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(github_id) DO UPDATE SET
       username = excluded.username,
       avatar_url = excluded.avatar_url,
       access_token = excluded.access_token,
       last_login = datetime('now')`
  ).bind(github_id, username, avatar_url, accessToken).run();

  await ensureSnacklistList(accessToken, env, github_id);

  const stars = await fetchAllStars(accessToken);

  if (stars.length) {
    const { results: existing } = await env.DB.prepare(
      "SELECT repo_name FROM bookmarks WHERE github_id = ?"
    ).bind(github_id).all();
    const existingSet = new Set(existing.map((r) => r.repo_name));
    const newStars = stars.filter((name) => !existingSet.has(name));
    if (newStars.length) {
      const stmts = newStars.map((repo) =>
        env.DB.prepare(
          "INSERT OR IGNORE INTO bookmarks (github_id, repo_name) VALUES (?, ?)"
        ).bind(github_id, repo)
      );
      const BATCH_SIZE = 50;
      for (let i = 0; i < stmts.length; i += BATCH_SIZE) {
        await env.DB.batch(stmts.slice(i, i + BATCH_SIZE));
      }
    }
  }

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
