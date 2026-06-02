import { getAuthUser } from "../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT repo_name, created_at FROM bookmarks WHERE github_id = ? ORDER BY created_at DESC"
  ).bind(user.sub).all();

  return new Response(JSON.stringify({ bookmarks: results }), {
    headers: { "Content-Type": "application/json" },
  });
}

export async function onRequestPut({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await request.json();
  const repos = body.bookmarks;
  if (!Array.isArray(repos) || !repos.every((r) => typeof r === "string" && r.includes("/"))) {
    return new Response(JSON.stringify({ error: "Invalid bookmarks array" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const stmts = [
    env.DB.prepare("DELETE FROM bookmarks WHERE github_id = ?").bind(user.sub),
    ...repos.map((repo) =>
      env.DB.prepare(
        "INSERT INTO bookmarks (github_id, repo_name) VALUES (?, ?)"
      ).bind(user.sub, repo)
    ),
  ];
  await env.DB.batch(stmts);

  return new Response(JSON.stringify({ ok: true, count: repos.length }), {
    headers: { "Content-Type": "application/json" },
  });
}
