import { getAuthUser } from "../lib/auth.js";

const GH_GRAPHQL = "https://api.github.com/graphql";
const GH_HEADERS = (token) => ({
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
  "User-Agent": "Snacklist",
});

async function graphql(token, query, variables = {}) {
  const res = await fetch(GH_GRAPHQL, {
    method: "POST",
    headers: GH_HEADERS(token),
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

async function getOrCreateList(token, env, userId) {
  const { results } = await env.DB.prepare(
    "SELECT github_list_id FROM users WHERE github_id = ?"
  ).bind(userId).all();

  const cached = results[0]?.github_list_id;
  if (cached) return cached;

  const existing = await graphql(token, `{ viewer { lists(first: 20) { nodes { id name } } } }`);
  const found = existing.data?.viewer?.lists?.nodes?.find((l) => l.name === "snacklist");
  if (found) {
    await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(found.id, userId).run();
    return found.id;
  }

  const created = await graphql(token, `mutation($name: String!, $desc: String) {
    createUserList(input: { name: $name, description: $desc }) { list { id } }
  }`, { name: "snacklist", desc: "Bookmarks synced from snacklist.narun.in" });

  const listId = created.data?.createUserList?.list?.id;
  if (listId) {
    await env.DB.prepare("UPDATE users SET github_list_id = ? WHERE github_id = ?").bind(listId, userId).run();
  }
  return listId;
}

async function getRepoNodeId(token, owner, repo) {
  const data = await graphql(token, `query($owner: String!, $repo: String!) {
    repository(owner: $owner, name: $repo) { id }
  }`, { owner, repo });
  return data.data?.repository?.id || null;
}

async function addToList(token, listId, repoNodeId) {
  return graphql(token, `mutation($itemId: ID!, $listIds: [ID!]!) {
    updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) { clientMutationId }
  }`, { itemId: repoNodeId, listIds: [listId] });
}

async function removeFromList(token, listId, repoNodeId) {
  return graphql(token, `mutation($itemId: ID!, $listIds: [ID!]!) {
    updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) { clientMutationId }
  }`, { itemId: repoNodeId, listIds: [] });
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
    return new Response(JSON.stringify({ error: "Invalid request" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { results } = await env.DB.prepare(
    "SELECT access_token FROM users WHERE github_id = ?"
  ).bind(user.sub).all();

  const token = results[0]?.access_token;
  if (!token) {
    return new Response(JSON.stringify({ error: "No GitHub token, please sign out and sign back in" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const [owner, name] = repo.split("/");
  const repoNodeId = await getRepoNodeId(token, owner, name);
  if (!repoNodeId) {
    return new Response(JSON.stringify({ error: "Repository not found on GitHub" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (action === "star") {
    await fetch(`https://api.github.com/user/starred/${repo}`, {
      method: "PUT",
      headers: { ...GH_HEADERS(token), "Content-Length": "0" },
    });

    const listId = await getOrCreateList(token, env, user.sub);
    if (listId) {
      await addToList(token, listId, repoNodeId);
    }
  } else {
    const listId = await getOrCreateList(token, env, user.sub);
    if (listId) {
      await removeFromList(token, listId, repoNodeId);
    }

    await fetch(`https://api.github.com/user/starred/${repo}`, {
      method: "DELETE",
      headers: GH_HEADERS(token),
    });
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json" },
  });
}
