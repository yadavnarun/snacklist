import { getAuthUser } from "../../lib/auth.js";
import { privateJson, unauthorized, isValidRepoName } from "../../lib/http.js";

import { MAX_BOOKMARKS } from "../bookmarks.js";

async function resolve(request, env, params) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) return { error: unauthorized() };
  const repoName = params.repo?.join("/");
  if (!isValidRepoName(repoName)) return { error: privateJson({ error: "Invalid repo name" }, { status: 400 }) };
  return { user, repoName };
}

/** Add one bookmark (idempotent). */
export async function onRequestPut({ request, env, params }) {
  const { user, repoName, error } = await resolve(request, env, params);
  if (error) return error;

  const { results } = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookmarks WHERE github_id = ?")
    .bind(user.sub).all();
  if ((results?.[0]?.n || 0) >= MAX_BOOKMARKS) {
    return privateJson({ error: `Too many bookmarks (max ${MAX_BOOKMARKS})` }, { status: 413 });
  }

  await env.DB.prepare("INSERT OR IGNORE INTO bookmarks (github_id, repo_name) VALUES (?, ?)")
    .bind(user.sub, repoName).run();
  return privateJson({ ok: true });
}

/** Remove one bookmark. */
export async function onRequestDelete({ request, env, params }) {
  const { user, repoName, error } = await resolve(request, env, params);
  if (error) return error;

  await env.DB.prepare("DELETE FROM bookmarks WHERE github_id = ? AND repo_name = ?")
    .bind(user.sub, repoName).run();
  return privateJson({ ok: true });
}
