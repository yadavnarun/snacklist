import { getAuthUser } from "../../lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({
    github_id: user.sub,
    username: user.username,
    avatar_url: user.avatar,
  }), {
    headers: { "Content-Type": "application/json" },
  });
}
