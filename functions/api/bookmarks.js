import { getAuthUser } from "../lib/auth.js";
import { privateJson, unauthorized, isValidRepoName } from "../lib/http.js";

export const MAX_BOOKMARKS = 1000;

export async function onRequestGet({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) return unauthorized();

  const { results } = await env.DB.prepare(
    "SELECT repo_name, created_at FROM bookmarks WHERE github_id = ? ORDER BY created_at DESC"
  ).bind(user.sub).all();

  return privateJson({ bookmarks: results });
}

/** Replaces the user's full bookmark set. Body: { bookmarks: ["owner/repo", ...] } */
export async function onRequestPut({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) return unauthorized();

  let body;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Invalid JSON" }, { status: 400 });
  }

  const repos = body?.bookmarks;
  if (!Array.isArray(repos) || !repos.every(isValidRepoName)) {
    return privateJson({ error: "Invalid bookmarks array" }, { status: 400 });
  }
  const unique = [...new Set(repos)];
  if (unique.length > MAX_BOOKMARKS) {
    return privateJson({ error: `Too many bookmarks (max ${MAX_BOOKMARKS})` }, { status: 413 });
  }

  // Delete + insert runs as one D1 batch, which is atomic.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM bookmarks WHERE github_id = ?").bind(user.sub),
    ...unique.map((repo) =>
      env.DB.prepare("INSERT OR IGNORE INTO bookmarks (github_id, repo_name) VALUES (?, ?)").bind(user.sub, repo)
    ),
  ]);

  return privateJson({ ok: true, count: unique.length });
}
