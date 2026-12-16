// Thin GitHub API helpers for the bookmark <-> "snacklist" star list sync.

export const LIST_NAME = "snacklist";
const GH_GRAPHQL = "https://api.github.com/graphql";

export function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "Snacklist",
  };
}

export async function graphql(token, query, variables = {}) {
  const res = await fetch(GH_GRAPHQL, {
    method: "POST",
    headers: ghHeaders(token),
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL ${res.status}`);
  const body = await res.json();
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data;
}

/** Finds the user's "snacklist" list, creating it if needed. Returns its node id. */
export async function findOrCreateList(token, description) {
  const data = await graphql(token, `{ viewer { lists(first: 100) { nodes { id name } } } }`);
  const found = data?.viewer?.lists?.nodes?.find((l) => l.name === LIST_NAME);
  if (found) return found.id;
  const created = await graphql(
    token,
    `mutation($name: String!, $desc: String) {
      createUserList(input: { name: $name, description: $desc }) { list { id } }
    }`,
    { name: LIST_NAME, desc: description }
  );
  return created?.createUserList?.list?.id || null;
}

/** All repos ("owner/name") in the given list, paginated. */
export async function listRepos(token, listId) {
  const repos = [];
  let after = null;
  for (let page = 0; page < 20; page++) {
    const data = await graphql(
      token,
      `query($id: ID!, $after: String) {
        node(id: $id) { ... on UserList {
          items(first: 100, after: $after) {
            nodes { ... on Repository { nameWithOwner } }
            pageInfo { hasNextPage endCursor }
          }
        } }
      }`,
      { id: listId, after }
    );
    const items = data?.node?.items;
    if (!items) break;
    for (const n of items.nodes) if (n?.nameWithOwner) repos.push(n.nameWithOwner);
    if (!items.pageInfo.hasNextPage) break;
    after = items.pageInfo.endCursor;
  }
  return repos;
}

export async function repoNodeId(token, owner, name) {
  const data = await graphql(
    token,
    `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }`,
    { owner, name }
  );
  return data?.repository?.id || null;
}

/**
 * Ids of every list of the viewer that currently contains `repo`.
 * updateUserListsForItem *replaces* an item's memberships, so we must know all of them
 * before adding/removing one, or we'd silently drop the repo from the user's other lists.
 */
export async function listsContaining(token, repo) {
  const data = await graphql(token, `{ viewer { lists(first: 100) { nodes { id } } } }`);
  const ids = (data?.viewer?.lists?.nodes || []).map((l) => l.id);
  const target = repo.toLowerCase();
  const containing = [];
  for (const id of ids) {
    const repos = await listRepos(token, id);
    if (repos.some((r) => r.toLowerCase() === target)) containing.push(id);
  }
  return containing;
}

/** Replaces the set of lists the repo belongs to. */
export async function setRepoLists(token, repoId, listIds) {
  await graphql(
    token,
    `mutation($itemId: ID!, $listIds: [ID!]!) {
      updateUserListsForItem(input: { itemId: $itemId, listIds: $listIds }) { clientMutationId }
    }`,
    { itemId: repoId, listIds }
  );
}

export async function setStarred(token, repo, starred) {
  const res = await fetch(`https://api.github.com/user/starred/${repo}`, {
    method: starred ? "PUT" : "DELETE",
    headers: { ...ghHeaders(token), "Content-Length": "0" },
  });
  if (!res.ok && res.status !== 404) throw new Error(`GitHub star ${res.status}`);
}
