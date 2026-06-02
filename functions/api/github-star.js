import { getAuthUser } from "../lib/auth.js";

async function getToken(env, userId) {
  const { results } = await env.DB.prepare(
    "SELECT access_token FROM users WHERE github_id = ?"
  ).bind(userId).all();
  return results[0]?.access_token || null;
}

async function starRepo(token, repo) {
  return fetch(`https://api.github.com/user/starred/${repo}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
      "Content-Length": "0",
    },
  });
}

async function unstarRepo(token, repo) {
  return fetch(`https://api.github.com/user/starred/${repo}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
    },
  });
}

export async function onRequestPost({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await request.json();
  const { repo, action } = body;
  if (!repo || !repo.includes("/") || !["star", "unstar"].includes(action)) {
    return new Response(JSON.stringify({ error: "Invalid request: need repo and action (star/unstar)" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const token = await getToken(env, user.sub);
  if (!token) {
    return new Response(JSON.stringify({ error: "No GitHub token, please sign out and sign back in" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const res = action === "star" ? await starRepo(token, repo) : await unstarRepo(token, repo);
  const ok = res.status === 204;

  return new Response(JSON.stringify({ ok, status: res.status }), {
    headers: { "Content-Type": "application/json" },
  });
}
