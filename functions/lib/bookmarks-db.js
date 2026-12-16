// D1 helpers for the bookmarks table. The free plan caps each Worker invocation at 50 D1
// queries and each query at 100 bound parameters, so inserts go in multi-row chunks.

const PARAMS_PER_QUERY = 100;
const ROWS_PER_INSERT = PARAMS_PER_QUERY / 2; // (github_id, repo_name)

/** Prepared multi-row INSERT OR IGNORE statements covering `repos` (ceil(n/50) statements). */
export function insertBookmarks(db, githubId, repos) {
  const stmts = [];
  for (let i = 0; i < repos.length; i += ROWS_PER_INSERT) {
    const chunk = repos.slice(i, i + ROWS_PER_INSERT);
    stmts.push(
      db.prepare(`INSERT OR IGNORE INTO bookmarks (github_id, repo_name) VALUES ${chunk.map(() => "(?, ?)").join(", ")}`)
        .bind(...chunk.flatMap((repo) => [githubId, repo]))
    );
  }
  return stmts;
}
