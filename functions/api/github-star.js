import { getAuthUser } from "../lib/auth.js";

export async function onRequestPut({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { repo } = await request.json();
  if (!repo || !repo.includes("/")) {
    return new Response(JSON.stringify({ error: "Invalid repo" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT access_token FROM users WHERE github_id = ?"
  ).bind(user.sub).all();

  const token = results[0]?.access_token;
  if (!token) {
    return new Response(JSON.stringify({ error: "No GitHub token, please re-login" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const res = await fetch(`https://api.github.com/user/starred/${repo}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
      "Content-Length": "0",
    },
  });

  return new Response(JSON.stringify({ ok: res.status === 204, status: res.status }), {
    headers: { "Content-Type": "application/json" },
  });
}

export async function onRequestDelete({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { repo } = await request.json();
  if (!repo || !repo.includes("/")) {
    return new Response(JSON.stringify({ error: "Invalid repo" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT access_token FROM users WHERE github_id = ?"
  ).bind(user.sub).all();

  const token = results[0]?.access_token;
  if (!token) {
    return new Response(JSON.stringify({ error: "No GitHub token, please re-login" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const res = await fetch(`https://api.github.com/user/starred/${repo}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Snacklist",
    },
  });

  return new Response(JSON.stringify({ ok: res.status === 204, status: res.status }), {
    headers: { "Content-Type": "application/json" },
  });
}
