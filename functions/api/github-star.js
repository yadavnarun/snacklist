import { getAuthUser } from "../lib/auth.js";
import { privateJson, unauthorized, isValidRepoName, siteOrigin } from "../lib/http.js";
import { decryptToken } from "../lib/token-crypto.js";
import { findOrCreateList, repoNodeId, listsContaining, setRepoLists, setStarred, IncompleteListError } from "../lib/github.js";

async function getSnacklistListId(token, env, request, userId, cached) {
  if (cached) return cached;
  const host = new URL(siteOrigin(request, env)).host;
  const id = await findOrCreateList(token, `Bookmarks synced from ${host}`);
  if (id) {
    await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(id, userId).run();
  }
  return id;
}

/**
 * POST { repo, action: "star" | "unstar" }
 * star:   stars the repo and adds it to the user's "snacklist" list (other lists untouched).
 * unstar: removes the repo from the "snacklist" list only. The GitHub star itself is kept,
 *         because we can't tell whether the user starred it before using Snacklist.
 */
export async function onRequestPost({ request, env }) {
  const user = await getAuthUser(request, env.JWT_SECRET);
  if (!user) return unauthorized();

  let body;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Invalid JSON" }, { status: 400 });
  }
  const { repo, action } = body || {};
  if (!isValidRepoName(repo) || !["star", "unstar"].includes(action)) {
    return privateJson({ error: "Invalid request" }, { status: 400 });
  }

  const { results } = await env.DB.prepare(
    "SELECT access_token, github_list_id FROM users WHERE github_id = ?"
  ).bind(user.sub).all();
  const token = await decryptToken(results[0]?.access_token, env);
  if (!token) {
    return privateJson({ error: "GitHub session expired. Sign out and sign back in." }, { status: 401 });
  }

  try {
    const [owner, name] = repo.split("/");
    const id = await repoNodeId(token, owner, name);
    if (!id) return privateJson({ error: "Repository not found on GitHub" }, { status: 404 });

    const listId = await getSnacklistListId(token, env, request, user.sub, results[0]?.github_list_id);
    if (!listId) return privateJson({ error: "Could not access your GitHub lists" }, { status: 502 });

    const memberships = await listsContaining(token, repo);

    if (action === "star") {
      await setStarred(token, repo, true);
      if (!memberships.includes(listId)) await setRepoLists(token, id, [...memberships, listId]);
    } else if (memberships.includes(listId)) {
      await setRepoLists(token, id, memberships.filter((l) => l !== listId));
    }
  } catch (err) {
    // Details go to logs, not to the client.
    console.error("github-star failed", err);
    const tooBig = err instanceof IncompleteListError;
    return privateJson(
      { error: tooBig ? "Your GitHub lists are too large to update safely; saved here only." : "GitHub sync failed. Try again." },
      { status: tooBig ? 409 : 502 }
    );
  }

  return privateJson({ ok: true });
}
