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

// Upper bound on list pages we will walk. Hitting it means we can't see a complete list,
// and since updateUserListsForItem *replaces* memberships, callers must not mutate then.
const MAX_LIST_PAGES = 20;

export class IncompleteListError extends Error {}

const ITEMS = `items(first: 100, after: $after) {
  nodes { ... on Repository { nameWithOwner } }
  pageInfo { hasNextPage endCursor }
}`;

/** Remaining pages of one list after `after`. */
async function restOfList(token, listId, after) {
  const repos = [];
  for (let page = 0; after; page++) {
    if (page >= MAX_LIST_PAGES) throw new IncompleteListError(`List ${listId} is too large to read completely`);
    const data = await graphql(token, `query($id: ID!, $after: String) { node(id: $id) { ... on UserList { ${ITEMS} } } }`, { id: listId, after });
    const items = data?.node?.items;
    if (!items) throw new IncompleteListError(`List ${listId} could not be read`);
    for (const n of items.nodes) if (n?.nameWithOwner) repos.push(n.nameWithOwner);
    after = items.pageInfo.hasNextPage ? items.pageInfo.endCursor : null;
  }
  return repos;
}

/** All repos ("owner/name") in the given list. Throws IncompleteListError rather than return a partial list. */
export async function listRepos(token, listId) {
  const data = await graphql(token, `query($id: ID!, $after: String) { node(id: $id) { ... on UserList { ${ITEMS} } } }`, { id: listId, after: null });
  const items = data?.node?.items;
  if (!items) throw new IncompleteListError(`List ${listId} could not be read`);
  const first = items.nodes.map((n) => n?.nameWithOwner).filter(Boolean);
  return items.pageInfo.hasNextPage ? [...first, ...(await restOfList(token, listId, items.pageInfo.endCursor))] : first;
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
  // One query returns every list with its first 100 items; only larger lists need more calls.
  // This keeps the common case at a single GitHub subrequest.
  const data = await graphql(
    token,
    `query($after: String) { viewer { lists(first: 100) {
      pageInfo { hasNextPage }
      nodes { id ${ITEMS} }
    } } }`,
    { after: null }
  );
  const lists = data?.viewer?.lists;
  if (!lists) throw new IncompleteListError("Could not read your GitHub lists");
  if (lists.pageInfo.hasNextPage) throw new IncompleteListError("More than 100 GitHub lists; refusing to edit memberships");
  const target = repo.toLowerCase();
  const has = (names) => names.some((r) => r.toLowerCase() === target);
  const containing = [];
  for (const list of lists.nodes) {
    let names = list.items.nodes.map((n) => n?.nameWithOwner).filter(Boolean);
    if (!has(names) && list.items.pageInfo.hasNextPage) names = await restOfList(token, list.id, list.items.pageInfo.endCursor);
    if (has(names)) containing.push(list.id);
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
