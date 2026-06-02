import { getAuthUser } from "../../lib/auth.js";

export async function onRequestDelete({ request, env, params }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const repoName = params.repo?.join("/");
  if (!repoName || !repoName.includes("/")) {
    return new Response(JSON.stringify({ error: "Invalid repo name" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  await env.DB.prepare(
    "DELETE FROM bookmarks WHERE github_id = ? AND repo_name = ?"
  ).bind(user.sub, repoName).run();

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" },
  });
}
