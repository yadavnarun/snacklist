import { getAuthUser } from "../../lib/auth.js";
import { privateJson, unauthorized } from "../../lib/http.js";

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) return unauthorized();
  return privateJson({ github_id: user.sub, username: user.username, avatar_url: user.avatar });
}
